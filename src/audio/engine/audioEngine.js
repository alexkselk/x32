import { createTestGraph } from './testGraph.js';
import { compileTestPath, DEFAULT_LISTEN_LEVEL, isListenLevel, TEST_PATH_ID } from './testPath.js';

export const isAudioSupported = () => typeof globalThis.AudioContext === 'function'
  || typeof globalThis.webkitAudioContext === 'function';
function makeContext() {
  const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (typeof AudioContext !== 'function') throw new Error('Web Audio API недоступен');
  return new AudioContext();
}
async function closeContext(context) {
  if (context && context.state !== 'closed') {
    try { await context.close(); }
    catch { /* All graph nodes are disconnected before closing. */ }
  }
}

/** Browser-only runtime. Context is created solely by explicit start(). */
export function createAudioEngine({ store, createContext = makeContext, compilePlan = compileTestPath, createGraph = createTestGraph, prepareContext = null, scope = TEST_PATH_ID } = {}) {
  if (typeof store?.getState !== 'function' || typeof store.subscribe !== 'function' || typeof createContext !== 'function')
    throw new TypeError('Audio engine requires a console store and context factory');

  let context = null, graph = null, generation = 0, pendingStart = null, lifecycle = 'idle';
  let listeningLevel = DEFAULT_LISTEN_LEVEL, scheduledRevision = null, appliedRevision = null, faultMessage = null;
  let destroyed = false;

  function getStatus() {
    const contextState = context?.state ?? null;
    const status = lifecycle === 'running' && contextState !== 'running' ? 'suspended' : lifecycle;
    return { status, contextState, listeningLevel, scheduledRevision, appliedRevision, error: faultMessage, scope };
  }
  function detach() {
    const old = context;
    graph?.dispose();
    graph = null;
    context = null;
    scheduledRevision = appliedRevision = null;
    return old;
  }
  function fault(error) {
    generation++;
    pendingStart = null;
    faultMessage = error instanceof Error ? error.message : 'Audio engine fault';
    lifecycle = 'fault';
    void closeContext(detach());
  }
  function schedule(state, options) {
    if (!graph) return;
    graph.apply(compilePlan(state), listeningLevel, options);
    scheduledRevision = state.revision;
  }
  const unsubscribe = store.subscribe((state,event) => {
    if (!graph || lifecycle !== 'running' || event.status !== 'accepted') return;
    try { schedule(state); }
    catch (error) { fault(error); }
  });

  // resume() is invoked synchronously, within the originating user click.
  function start() {
    if (destroyed) return Promise.resolve(getStatus());
    if (pendingStart) return pendingStart;
    if (lifecycle === 'running' && context?.state === 'running') return Promise.resolve(getStatus());
    const ticket = ++generation;
    lifecycle = 'starting';
    faultMessage = null;
    let resume, preparation;
    try {
      if (context?.state === 'closed') detach();
      if (!context) {
        context = createContext();
        graph = createGraph(context);
        preparation=prepareContext?.(context);
      }
      resume = context.resume();
    } catch (error) {
      fault(error);
      return Promise.resolve(getStatus());
    }
    const task = Promise.all([resume,preparation]).then(() => {
      if (ticket !== generation) return getStatus();
      if (context.state !== 'running') throw new Error('AudioContext не перешёл в running');
      schedule(store.getState());
      graph.start();
      lifecycle = 'running';
      return getStatus();
    }).catch(error => {
      if (ticket === generation) fault(error);
      return getStatus();
    }).finally(() => { if (ticket === generation) pendingStart = null; });
    pendingStart = task;
    return task;
  }
  async function stop() {
    generation++;
    pendingStart = null;
    lifecycle = 'stopped';
    faultMessage = null;
    const old = detach(); // disconnect immediately, even if close() or resume() is pending
    await closeContext(old);
    return getStatus();
  }
  function setListeningLevel(value) {
    if (destroyed || !isListenLevel(value)) return false;
    listeningLevel = value;
    try {
      if (lifecycle === 'running') schedule(store.getState());
      return true;
    } catch (error) { fault(error); return false; }
  }

  function readTelemetry({spectrum=false}={}) {
    if (lifecycle !== 'running' || context?.state !== 'running' || !graph)
      return { ...getStatus(), valid: false, taps: null, reason: 'not-running' };
    try {
      if (!graph.isReady()) return { ...getStatus(), valid: false, taps: null, reason: 'settling' };
      const taps = graph.measure({spectrum});
      if (!taps) return { ...getStatus(), valid: false, taps: null, reason: 'invalid-samples' };
      appliedRevision = scheduledRevision;
      return { ...getStatus(), valid: true, taps, sampleRate: context.sampleRate, audioTime: context.currentTime };
    } catch (error) {
      fault(error);
      return { ...getStatus(), valid: false, taps: null, reason: 'fault' };
    }
  }
  async function dispose() {
    destroyed = true;
    unsubscribe();
    await stop();
  }
  function refreshPlan() {
    try { if(lifecycle==='running')schedule(store.getState()); return true; }
    catch(error){fault(error);return false;}
  }
  return Object.freeze({ start, stop, dispose, getStatus, setListeningLevel, readTelemetry, refreshPlan });
}

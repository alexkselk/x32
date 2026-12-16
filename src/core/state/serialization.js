import { validateState } from './validateState.js';

export class SnapshotError extends Error {
  constructor(message, issues = []) {
    super(message);
    this.name = 'SnapshotError';
    this.issues = issues;
  }
}
function requireValid(value) {
  const result = validateState(value);
  if (!result.ok) throw new SnapshotError('Invalid stage-01 snapshot', result.errors);
  return value;
}
export function serializeState(state) {
  requireValid(state);
  return JSON.stringify(state, null, 2);
}
export function deserializeState(json) {
  if (typeof json !== 'string') throw new SnapshotError('Expected JSON text');
  let value;
  try { value = JSON.parse(json); }
  catch { throw new SnapshotError('Malformed JSON'); }
  return requireValid(value);
}

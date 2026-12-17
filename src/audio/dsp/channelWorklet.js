import { createMonitorLimiter } from './monitorLimiter.js?v=07.6';
import { createStage } from './channelDSP.js?v=07.9';
import { createFxStage } from './fxDSP.js?v=07.6';
class ChannelStage extends AudioWorkletProcessor {
  constructor(options){
    super();const {kind,config}=options.processorOptions;
    this.stage=kind==='fx'?createFxStage(sampleRate,config):createStage(kind,sampleRate,config);this.kind=kind;this.blocks=0;
    this.port.onmessage=e=>{if(e.data?.dispose)this.disposed=true;else this.stage.configure(e.data);};
  }
  process(inputs,outputs){
    if(this.disposed)return false;
    const out=outputs[0]?.[0];if(!out)return true;
    this.stage.process(inputs[0]?.[0],out);
    if((this.kind==='gate'||this.kind==='dynamics')&&++this.blocks%16===0)
      this.port.postMessage({gainReductionDb:this.stage.reductionDb,detectorDb:this.stage.detectorDb,appliedGainDb:this.stage.appliedGainDb});
    return true;
  }
}
registerProcessor('x32-channel-stage',ChannelStage);

class MonitorLimiter extends AudioWorkletProcessor {
  constructor(){
    super();this.limiter=createMonitorLimiter(sampleRate);this.blocks=0;this.maxReduction=0;
    this.port.onmessage=e=>{if(e.data?.dispose)this.disposed=true;};
  }
  process(inputs,outputs){
    if(this.disposed)return false;
    const L=outputs[0]?.[0],R=outputs[1]?.[0];
    if(!L||!R)return true;
    this.limiter.process(inputs[0]?.[0],inputs[1]?.[0],L,R);
    this.maxReduction=Math.max(this.maxReduction,this.limiter.reductionDb);
    if(++this.blocks%16===0){this.port.postMessage({gainReductionDb:this.maxReduction});this.maxReduction=0;}
    return true;
  }
}
registerProcessor('x32-monitor-limiter',MonitorLimiter);

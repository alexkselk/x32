import { createStage } from './channelDSP.js?v=07';
import { createFxStage } from './fxDSP.js?v=07';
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
      this.port.postMessage({gainReductionDb:this.stage.reductionDb});
    return true;
  }
}
registerProcessor('x32-channel-stage',ChannelStage);

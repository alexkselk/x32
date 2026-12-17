import { pad } from '../../core/registry/entities.js';

const MAX_ARCHIVE=128*1024*1024,MAX_PCM=256*1024*1024,MAX_TRACKS=32;
const MAX_SECONDS=60;
const wavName=name=>name.split('/').pop();
const audioEntry=name=>/\.wav$/i.test(name)&&!/(^|\/)__MACOSX\//.test(name)&&!wavName(name).startsWith('._');
const sortTracks=(a,b)=>a.name.localeCompare(b.name,'en',{numeric:true,sensitivity:'base'});

// Read the ZIP central directory, not arbitrary local-header sizes. No filesystem
// extraction or upload; support ordinary stored and deflated WAV entries.
export function zipWavEntries(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
  let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){eocd=i;break;}
  if(eocd<0)throw new Error('ZIP: не найдён каталог архива');
  if(u16(eocd+4)||u16(eocd+6)||u16(eocd+8)!==u16(eocd+10))throw new Error('Многотомный ZIP не поддерживается');
  const count=u16(eocd+10),end=u32(eocd+16)+u32(eocd+12);
  let pos=u32(eocd+16),total=0;const entries=[];
  if(count>4096||end>eocd)throw new Error('ZIP: некорректный каталог');
  for(let i=0;i<count;i++){
    if(pos+46>end||u32(pos)!==0x02014b50)throw new Error('ZIP: повреждён каталог');
    const flags=u16(pos+8),method=u16(pos+10),compressed=u32(pos+20),size=u32(pos+24),nameLen=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),offset=u32(pos+42);
    const next=pos+46+nameLen+extra+comment;if(next>end)throw new Error('ZIP: неверная запись');
    const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+nameLen));pos=next;
    if(!audioEntry(name))continue;
    if((flags&1)||![0,8].includes(method))throw new Error('ZIP: WAV зашифрован или неподдерживаемый метод сжатия');
    if(offset+30>end||u32(offset)!==0x04034b50)throw new Error('ZIP: повреждён локальный заголовок');
    const start=offset+30+u16(offset+26)+u16(offset+28);
    if(start+compressed>eocd||!size||size>MAX_PCM||(method===0&&compressed!==size))throw new Error('ZIP: неверный размер дорожки');
    total+=size;
    if(total>MAX_PCM||entries.length>=MAX_TRACKS)throw new Error('Слишком большой мультитрек; выберите короткий Edited Excerpt');
    entries.push({name:wavName(name),method,size,compressed:bytes.subarray(start,start+compressed)});
  }
  if(!entries.length)throw new Error('В ZIP нет WAV-дорожек');
  return entries.sort(sortTracks);
}

async function unpack(entry){
  if(entry.method===0)return entry.compressed.slice().buffer;
  if(typeof DecompressionStream!=='function')throw new Error('Этот браузер не распаковывает ZIP. Распакуйте архив и выберите WAV-файлы.');
  const stream=new Blob([entry.compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader=stream.getReader(),out=new Uint8Array(entry.size);let offset=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      if(offset+value.length>out.length)throw new Error('ZIP: распакованный размер не совпадает');
      out.set(value,offset);offset+=value.length;
    }
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(offset!==out.length)throw new Error('ZIP: распакованный размер не совпадает');
  return out.buffer;
}
export async function readMultitrack(files,{createDecoder}={}){
  files=Array.from(files??[]);
  if(!files.length)throw new Error('Выберите ZIP или все WAV-дорожки');
  let entries;
  const isZip=files.length===1&&/\.zip$/i.test(files[0].name);
  if(isZip){
    if(files[0].size>MAX_ARCHIVE)throw new Error('Выберите короткий Edited Excerpt, не полную запись');
    entries=zipWavEntries(new Uint8Array(await files[0].arrayBuffer())).map(e=>({name:e.name,read:()=>unpack(e)}));
  }else{
    if(files.length>MAX_TRACKS||files.some(f=>!audioEntry(f.name))||files.reduce((n,f)=>n+f.size,0)>MAX_PCM)
      throw new Error('Выберите ZIP или до 32 WAV-файлов (не более 256 МБ)');
    entries=files.map(f=>({name:f.name,read:()=>f.arrayBuffer()})).sort(sortTracks);
  }
  const Offline=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext;
  const decoder=createDecoder?createDecoder():Offline?new Offline(1,1,44100):null;
  if(!decoder)throw new Error('Web Audio: декодирование WAV недоступно');
  const tracks=[];let minLength=Infinity,maxLength=0,rate=null;
  for(const entry of entries){
    const audio=await decoder.decodeAudioData(await entry.read());
    if(![1,2].includes(audio.numberOfChannels)||!audio.length||!Number.isFinite(audio.sampleRate))throw new Error('Неподдерживаемый WAV: '+entry.name);
    rate??=audio.sampleRate;
    if(audio.sampleRate!==rate)throw new Error('Дорожки не удалось привести к общей частоте');
    const length=Math.min(audio.length,Math.round(MAX_SECONDS*rate));
    minLength=Math.min(minLength,length);maxLength=Math.max(maxLength,length);
    const name=wavName(entry.name).replace(/\.wav$/i,'').replace(/^\d+[\s._-]*/,'').replace(/_/g,' ').trim()||wavName(entry.name);
    for(let i=0;i<audio.numberOfChannels;i++){
      if(tracks.length>=MAX_TRACKS)throw new Error('После разделения стерео превышен лимит 32 Local In');
      // Preserve source levels, independent mic channels and stereo components.
      const buffer=audio.numberOfChannels===1&&length===audio.length?audio:decoder.createBuffer(1,length,rate);
      if(buffer!==audio)buffer.getChannelData(0).set(audio.getChannelData(i).subarray(0,length));
      const n=pad(tracks.length+1),side=audio.numberOfChannels===2?i===0?' L':' R':'';
      tracks.push({channelId:'in:'+n,port:'port:local-in:'+n,label:name+side,file:entry.name,pan:side===' L'?-1:side===' R'?1:0,levelDb:-10,buffer});
    }
  }
  if(minLength<rate*.25||maxLength-minLength>rate*.1)throw new Error('Дорожки разной длины или слишком короткие — нужен синхронный экспорт от общего начала');
  const fade=Math.min(Math.round(rate*.008),Math.floor(minLength/2));
  for(const {buffer} of tracks){
    const x=buffer.getChannelData(0);
    for(let i=0;i<fade;i++){const g=i/Math.max(1,fade-1);x[i]*=g;x[minLength-1-i]*=g;}
  }
  return {tracks,loopSeconds:minLength/rate,fileCount:entries.length,title:isZip?files[0].name.replace(/\.zip$/i,''):'Локальный мультитрек'};
}

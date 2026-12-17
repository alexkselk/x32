import { pad } from '../../core/registry/entities.js';

const MAX_ARCHIVE=2*1024**3,MAX_TRACKS=32,MAX_DIRECTORY=16*1024**2,MAX_HEADER=16*1024**2;
const MAX_SECONDS=60,MAX_PREFIX=64*1024**2,MAX_FULL_PCM=512*1024**2;
const wavName=name=>name.split('/').pop();
const audioEntry=name=>/\.wav$/i.test(name)&&!/(^|\/)__MACOSX\//.test(name)&&!wavName(name).startsWith('._');
const sortTracks=(a,b)=>a.name.localeCompare(b.name,'en',{numeric:true,sensitivity:'base'});
const view=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
const fourCC=(bytes,offset=0)=>String.fromCharCode(...bytes.subarray(offset,offset+4));
const putCC=(bytes,offset,value)=>{for(let i=0;i<4;i++)bytes[offset+i]=value.charCodeAt(i);};
const readSlice=async(blob,start,end)=>new Uint8Array(await blob.slice(start,end).arrayBuffer());

// Only the ZIP tail, central directory, and small local headers are read into
// memory. Each WAV then gets its own bounded stream of compressed data.
export async function zipWavEntries(blob){
  if(blob.size>MAX_ARCHIVE)throw new Error('ZIP превышает 2 ГБ; выберите отдельные WAV или короткий фрагмент');
  const tailStart=Math.max(0,blob.size-65557),tail=await readSlice(blob,tailStart,blob.size),tv=view(tail);
  let eocd=-1;
  for(let i=tail.length-22;i>=0;i--)if(tv.getUint32(i,true)===0x06054b50&&i+22+tv.getUint16(i+20,true)===tail.length){eocd=i;break;}
  if(eocd<0)throw new Error('ZIP: не найдён каталог архива');
  if(tv.getUint16(eocd+4,true)||tv.getUint16(eocd+6,true)||tv.getUint16(eocd+8,true)!==tv.getUint16(eocd+10,true))
    throw new Error('Многотомный ZIP не поддерживается');
  const count=tv.getUint16(eocd+10,true),dirSize=tv.getUint32(eocd+12,true),dirStart=tv.getUint32(eocd+16,true);
  if(count>4096||dirSize>MAX_DIRECTORY||dirStart+dirSize>tailStart+eocd)throw new Error('ZIP: некорректный каталог или ZIP64');
  const bytes=await readSlice(blob,dirStart,dirStart+dirSize),v=view(bytes);
  const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
  let pos=0;const entries=[];
  for(let i=0;i<count;i++){
    if(pos+46>bytes.length||u32(pos)!==0x02014b50)throw new Error('ZIP: повреждён каталог');
    const flags=u16(pos+8),method=u16(pos+10),compressed=u32(pos+20),size=u32(pos+24),nameLen=u16(pos+28),extra=u16(pos+30),comment=u16(pos+32),offset=u32(pos+42);
    const next=pos+46+nameLen+extra+comment;if(next>bytes.length)throw new Error('ZIP: неверная запись');
    const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+nameLen));pos=next;
    if(!audioEntry(name))continue;
    if((flags&1)||![0,8].includes(method))throw new Error('ZIP: WAV зашифрован или неподдерживаемый метод сжатия');
    if(entries.length>=MAX_TRACKS||offset+30>dirStart||!size||size===0xffffffff||(method===0&&compressed!==size))
      throw new Error('ZIP: слишком много дорожек или неверный размер');
    const local=view(await readSlice(blob,offset,offset+30));
    if(local.getUint32(0,true)!==0x04034b50||local.getUint16(8,true)!==method)throw new Error('ZIP: повреждён локальный заголовок');
    const start=offset+30+local.getUint16(26,true)+local.getUint16(28,true);
    if(start+compressed>dirStart)throw new Error('ZIP: неверное расположение WAV');
    const part=blob.slice(start,start+compressed);
    entries.push({name:wavName(name),size,stream(){
      if(method===0)return part.stream();
      if(typeof DecompressionStream!=='function')throw new Error('Этот браузер не распаковывает ZIP. Распакуйте архив и выберите WAV-файлы.');
      try{return part.stream().pipeThrough(new DecompressionStream('deflate-raw'));}
      catch{throw new Error('Этот браузер не поддерживает Deflate ZIP. Распакуйте архив и выберите WAV-файлы.');}
    }});
  }
  if(!entries.length)throw new Error('В ZIP нет WAV-дорожек');
  return entries.sort(sortTracks);
}

// Rebuild a self-contained PCM/float WAV with requested frames, or all PCM in full mode.
// No decoded full song and no large uncompressed ZIP arrays. RIFF metadata
// (bext, JUNK, LIST, iXML, etc.) is skipped; fmt preserves extensible WAV data.
export async function readWavPrefix(stream,sourceSize,seconds=MAX_SECONDS){
  if(seconds!==Infinity&&(!Number.isFinite(seconds)||seconds<=0))throw new Error('Неверная длительность импорта');
  const full=seconds===Infinity,reader=stream.getReader();let chunk=new Uint8Array(0),offset=0,position=0;
  async function take(length,target=null){
    if(length<0||position+length>sourceSize)throw new Error('WAV: повреждён размер блока');
    let copied=0;
    while(copied<length){
      if(offset===chunk.length){const next=await reader.read();if(next.done)throw new Error('WAV: неожиданный конец файла');chunk=next.value;offset=0;continue;}
      const n=Math.min(length-copied,chunk.length-offset);
      if(target)target.set(chunk.subarray(offset,offset+n),copied);
      copied+=n;offset+=n;position+=n;
    }
  }
  const bytes=async n=>{const out=new Uint8Array(n);await take(n,out);return out;};
  try{
    const riff=await bytes(12);
    if(fourCC(riff)!=='RIFF'||fourCC(riff,8)!=='WAVE')throw new Error('Нужен обычный RIFF PCM WAV или WAV float');
    const riffEnd=view(riff).getUint32(4,true)+8;
    if(riffEnd>sourceSize||riffEnd<12)throw new Error('WAV: неверный RIFF размер');
    let fmt=null,rate=0,align=0;
    while(position+8<=riffEnd&&position<MAX_HEADER){
      const header=await bytes(8),id=fourCC(header),size=view(header).getUint32(4,true),padded=size+(size%2);
      if(position+padded>riffEnd)throw new Error('WAV: некорректный блок '+id);
      if(id==='fmt '){
        if(size<16||size>65536)throw new Error('WAV: неверный формат');
        fmt=await bytes(size);if(size%2)await take(1);
        const f=view(fmt),tag=f.getUint16(0,true),channels=f.getUint16(2,true),bits=f.getUint16(14,true);
        rate=f.getUint32(4,true);align=f.getUint16(12,true);
        const subtag=tag===0xfffe&&size>=40?f.getUint16(24,true):tag;
        if(![1,3].includes(subtag)||![1,2].includes(channels)||rate<8000||rate>192000||
          !(subtag===1?[8,16,24,32]:[32,64]).includes(bits)||align!==channels*bits/8)
          throw new Error('WAV: поддерживаются моно/стерео PCM 8–32 bit и IEEE float');
      }else if(id==='data'){
        if(!fmt||!align||size%align)throw new Error('WAV: неверный PCM блок');
        const cropped=full?size:Math.min(size,Math.floor(rate*seconds)*align),fmtPad=fmt.length%2,dataPad=cropped%2;
        if(cropped<align||cropped>(full?MAX_FULL_PCM:MAX_PREFIX))
          throw new Error(full?'WAV: одна дорожка превышает 512 МБ PCM':'WAV: слишком большая или пустая аудиодорожка');
        const dataOffset=12+8+fmt.length+fmtPad+8,out=new Uint8Array(dataOffset+cropped+dataPad),v=view(out);
        putCC(out,0,'RIFF');v.setUint32(4,out.length-8,true);putCC(out,8,'WAVE');
        putCC(out,12,'fmt ');v.setUint32(16,fmt.length,true);out.set(fmt,20);
        putCC(out,dataOffset-8,'data');v.setUint32(dataOffset-4,cropped,true);
        await take(cropped,out.subarray(dataOffset,dataOffset+cropped));
        return out.buffer;
      }else{
        if(position+padded>MAX_HEADER)throw new Error('WAV: слишком большой служебный заголовок');
        await take(padded);
      }
    }
    throw new Error('WAV: не найден PCM блок');
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function readMultitrack(files,{createDecoder,full=false,onProgress=()=>{}}={}){
  files=Array.from(files??[]);
  if(!files.length)throw new Error('Выберите ZIP или все WAV-дорожки');
  let entries;
  const isZip=files.length===1&&/\.zip$/i.test(files[0].name);
  if(isZip){
    entries=await zipWavEntries(files[0]);
  }else{
    if(files.length>MAX_TRACKS||files.some(f=>!audioEntry(f.name)))
      throw new Error('Выберите ZIP или до 32 WAV-файлов');
    entries=files.map(f=>({name:f.name,size:f.size,stream:()=>f.stream()})).sort(sortTracks);
  }
  const Offline=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext;
  const decoder=createDecoder?createDecoder():Offline?new Offline(1,1,44100):null;
  if(!decoder)throw new Error('Web Audio: декодирование WAV недоступно');
  const tracks=[];let minLength=Infinity,maxLength=0,rate=null;
  for(const [i,entry] of entries.entries()){
    onProgress({index:i+1,total:entries.length,name:entry.name});
    const audio=await decoder.decodeAudioData(await readWavPrefix(entry.stream(),entry.size,full?Infinity:MAX_SECONDS));
    if(![1,2].includes(audio.numberOfChannels)||!audio.length||!Number.isFinite(audio.sampleRate))throw new Error('Неподдерживаемый WAV: '+entry.name);
    rate??=audio.sampleRate;
    if(audio.sampleRate!==rate)throw new Error('Дорожки не удалось привести к общей частоте');
    const length=full?audio.length:Math.min(audio.length,Math.round(MAX_SECONDS*rate));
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

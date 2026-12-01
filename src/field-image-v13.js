/** Local raster field surfaces. This module has no renderer or network loader;
 * the same decoded pixels serve the floor image and the reflectance sensors. */
export const FIELD_IMAGE_LIMITS=Object.freeze({fileBytes:8*1024*1024,decodedPixels:16_000_000,maxSide:2048,dataUrlBytes:Math.floor(1.2*1024*1024),minimumMetres:.05,maximumMetres:12});
const keys=new Set(['version','name','dataUrl','pixelWidth','pixelHeight','width','depth','x','z','rotation','opacity','sensors','projection']);
const MIME=new Set(['image/png','image/jpeg','image/webp']);
const validated=new WeakMap(),sourceMemo=new Map(),decoded=new Map();
const MAX_SOURCE_MEMO=8,MAX_DECODED=4,MAX_PIXEL_BYTES=32*1024*1024;
let identity=0,clock=0;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const fail=message=>{throw new Error(message);};
const number=(value,min,max,label)=>{if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)fail(label+': допустимо от '+min+' до '+max+'.');return Object.is(value,-0)?0:value;};
const ascii=(bytes,offset,length)=>String.fromCharCode(...bytes.subarray(offset,offset+length));
const u16be=(b,p)=>(b[p]<<8)|b[p+1];
const u32be=(b,p)=>(b[p]*0x1000000+(b[p+1]<<16)+(b[p+2]<<8)+b[p+3])>>>0;
const u32le=(b,p)=>(b[p]+(b[p+1]<<8)+(b[p+2]<<16)+b[p+3]*0x1000000)>>>0;
const u24le=(b,p)=>b[p]+(b[p+1]<<8)+(b[p+2]<<16);
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes,start,end){let crc=0xffffffff;for(let i=start;i<end;i++)crc=crcTable[(crc^bytes[i])&255]^(crc>>>8);return(crc^0xffffffff)>>>0;}
function checkedDimensions(width,height){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>FIELD_IMAGE_LIMITS.decodedPixels)fail('Изображение должно содержать от 1 до 16 миллионов пикселей.');
 return {width,height};
}
function pngHeader(bytes){
 if(bytes.length<57||!bytes.subarray(0,8).every((v,i)=>v===[137,80,78,71,13,10,26,10][i]))fail('Повреждён заголовок PNG.');
 let offset=8,width=0,height=0,hasData=false,ended=false;
 while(offset+12<=bytes.length){
  const length=u32be(bytes,offset),end=offset+12+length,type=ascii(bytes,offset+4,4);
  if(end>bytes.length||!type.match(/^[A-Za-z]{4}$/))fail('PNG содержит повреждённый блок.');
  if(crc32(bytes,offset+4,end-4)!==u32be(bytes,end-4))fail('PNG повреждён: контрольная сумма блока не совпадает.');
  if(offset===8){
   if(type!=='IHDR'||length!==13)fail('PNG не содержит корректного IHDR.');
   width=u32be(bytes,offset+8);height=u32be(bytes,offset+12);checkedDimensions(width,height);
   const bitDepth=bytes[offset+16],colorType=bytes[offset+17],depths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
   if(!depths[colorType]?.includes(bitDepth)||bytes[offset+18]!==0||bytes[offset+19]!==0||bytes[offset+20]>1)fail('Неподдерживаемый формат пикселей PNG.');
  }else if(type==='IHDR')fail('PNG содержит повторный заголовок.');
  if(type==='acTL')fail('Анимированное изображение не подходит для покрытия поля. Сохраните один кадр как PNG.');
  if(type==='IDAT')hasData=hasData||length>0;
  offset=end;
  if(type==='IEND'){if(length!==0||offset!==bytes.length)fail('Некорректное окончание PNG.');ended=true;break;}
 }
 if(!hasData||!ended)fail('PNG обрезан или не содержит изображения.');
 return {mime:'image/png',width,height};
}
function jpegHeader(bytes){
 if(bytes.length<12||bytes[0]!==255||bytes[1]!==216)fail('Повреждён заголовок JPEG.');
 let p=2,width=0,height=0,scan=false,ended=false;
 while(p<bytes.length){
  if(bytes[p++]!==255)fail('JPEG содержит повреждённый маркер.');
  while(p<bytes.length&&bytes[p]===255)p++;
  const marker=bytes[p++];
  if(marker===217){ended=true;break;}
  if(marker===0||marker===216)fail('Некорректная последовательность JPEG.');
  if(marker===1||(marker>=208&&marker<=215))continue;
  if(p+2>bytes.length)fail('JPEG обрезан.');
  const length=u16be(bytes,p),end=p+length;if(length<2||end>bytes.length)fail('JPEG содержит обрезанный блок.');
  if(marker>=192&&marker<=207&&![196,200,204].includes(marker)){
   if(length<8)fail('Некорректный размер JPEG.');
   const h=u16be(bytes,p+3),w=u16be(bytes,p+5);checkedDimensions(w,h);
   if(width&&(width!==w||height!==h))fail('Размеры JPEG не согласованы.');width=w;height=h;
  }
  p=end;
  if(marker===218){
   scan=true;
   while(p<bytes.length){
    if(bytes[p]!==255){p++;continue;}
    if(p+1>=bytes.length)break;
    if(bytes[p+1]===0||(bytes[p+1]>=208&&bytes[p+1]<=215)){p+=2;continue;}
    break;
   }
  }
 }
 if(!width||!scan||!ended)fail('JPEG обрезан или не содержит изображения.');
 return {mime:'image/jpeg',width,height};
}
function webpHeader(bytes){
 if(bytes.length<30||ascii(bytes,0,4)!=='RIFF'||ascii(bytes,8,4)!=='WEBP'||u32le(bytes,4)+8!==bytes.length)fail('Повреждён контейнер WebP.');
 let p=12,width=0,height=0,frameWidth=0,frameHeight=0,hasImage=false;
 while(p+8<=bytes.length){
  const type=ascii(bytes,p,4),length=u32le(bytes,p+4),start=p+8,end=start+length;if(end>bytes.length)fail('WebP содержит обрезанный блок.');
  if(type==='ANIM'||type==='ANMF')fail('Анимированный WebP не подходит для покрытия поля.');
  if(type==='VP8X'){
   if(length!==10||(bytes[start]&2))fail('Анимированный или повреждённый WebP не поддерживается.');
   width=u24le(bytes,start+4)+1;height=u24le(bytes,start+7)+1;checkedDimensions(width,height);
  }else if(type==='VP8 '){
   if(length<10||bytes[start+3]!==157||bytes[start+4]!==1||bytes[start+5]!==42)fail('Повреждён кадр WebP.');
   frameWidth=(bytes[start+6]|bytes[start+7]<<8)&16383;frameHeight=(bytes[start+8]|bytes[start+9]<<8)&16383;hasImage=true;
  }else if(type==='VP8L'){
   if(length<5||bytes[start]!==47)fail('Повреждён lossless-кадр WebP.');
   const bits=u32le(bytes,start+1);if(bits>>>29)fail('Неподдерживаемая версия WebP.');
   frameWidth=(bits&16383)+1;frameHeight=((bits>>>14)&16383)+1;hasImage=true;
  }
  p=end+(length%2);
 }
 if(p!==bytes.length||!hasImage)fail('WebP обрезан или не содержит изображения.');
 checkedDimensions(frameWidth,frameHeight);
 if(width&&(width!==frameWidth||height!==frameHeight))fail('Размер кадра WebP не совпадает с контейнером.');
 return {mime:'image/webp',width:width||frameWidth,height:height||frameHeight};
}
function readHeader(bytes){
 if(bytes[0]===137&&bytes[1]===80)return pngHeader(bytes);
 if(bytes[0]===255&&bytes[1]===216)return jpegHeader(bytes);
 if(ascii(bytes,0,4)==='RIFF')return webpHeader(bytes);
 fail('Поддерживаются только PNG, JPEG и WebP. SVG и ссылки на изображения не принимаются.');
}
function sourceInfo(dataUrl){
 const existing=decoded.get(dataUrl)?.info||sourceMemo.get(dataUrl);if(existing)return existing;
 if(typeof dataUrl!=='string'||dataUrl.length>FIELD_IMAGE_LIMITS.dataUrlBytes)fail('Изображение в поле должно занимать не больше 1,2 МиБ после подготовки.');
 const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
 if(!match||match[2].length%4!==0)fail('Ожидается встроенный PNG, JPEG или WebP; внешние URL и SVG запрещены.');
 let raw;try{raw=atob(match[2]);}catch{fail('Не удалось прочитать данные изображения.');}
 const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),header=readHeader(bytes);
 if(header.mime!==match[1])fail('Тип изображения не соответствует его содержимому.');
 if(header.width>FIELD_IMAGE_LIMITS.maxSide||header.height>FIELD_IMAGE_LIMITS.maxSide)fail('Подготовленное изображение должно быть не больше 2048 пикселей по каждой стороне.');
 const info={...header,bytes,key:'field-image-'+(++identity).toString(36)};sourceMemo.set(dataUrl,info);
 while(sourceMemo.size>MAX_SOURCE_MEMO)sourceMemo.delete(sourceMemo.keys().next().value);
 return info;
}

export function normalizeFieldImage(raw){
 if(raw===null||raw===undefined)return null;
 if(typeof raw!=='object'||Array.isArray(raw))fail('Некорректное описание покрытия поля.');
 if(validated.has(raw))return raw;
 if(Object.keys(raw).some(key=>!keys.has(key)))fail('Покрытие содержит неизвестные параметры.');
 if(raw.version!==1)fail('Неподдерживаемая версия покрытия поля.');
 if(typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>80||/[\u0000-\u001f\u007f]/.test(raw.name))fail('Название изображения должно содержать от 1 до 80 символов.');
 const info=sourceInfo(raw.dataUrl);
 if(raw.pixelWidth!==info.width||raw.pixelHeight!==info.height)fail('Размеры пикселей не совпадают с заголовком изображения.');
 if(typeof raw.sensors!=='boolean')fail('Параметр считывания покрытия датчиками должен быть true или false.');
 if(raw.projection!==undefined&&!['ground','surface'].includes(raw.projection))fail('Неизвестная поверхность изображения.');
 const result=Object.freeze({version:1,name:raw.name.trim(),dataUrl:raw.dataUrl,pixelWidth:info.width,pixelHeight:info.height,
  width:number(raw.width,.05,12,'Ширина покрытия, м'),depth:number(raw.depth,.05,12,'Длина покрытия, м'),x:number(raw.x,-12,12,'Смещение X, м'),z:number(raw.z,-12,12,'Смещение Z, м'),rotation:number(raw.rotation,-Math.PI*8,Math.PI*8,'Поворот покрытия, рад'),opacity:number(raw.opacity,0,1,'Непрозрачность'),sensors:raw.sensors,...(raw.projection!==undefined?{projection:raw.projection}:{})});
 validated.set(result,info);return result;
}

export function fieldImageKey(image){
 if(!image)return 'no-field-image';
 const record=normalizeFieldImage(image),info=validated.get(record);
 return [info.key,record.width,record.depth,record.x,record.z,record.rotation,record.opacity,record.sensors?1:0,record.projection||'ground'].join(':');
}
export function fieldImageStatus(image){
 if(!image)return {status:'empty',error:null};
 try{const record=normalizeFieldImage(image),entry=decoded.get(record.dataUrl);return {status:entry?.status||'idle',error:entry?.error||null};}
 catch(error){return {status:'error',error:error.message};}
}
export function fieldImagePixels(image){
 const entry=image?.dataUrl?decoded.get(image.dataUrl):null;
 if(entry?.status!=='ready')return null;entry.used=++clock;return entry.pixels;
}
function trimDecoded(current){
 let entries=[...decoded.entries()],bytes=entries.reduce((sum,[,entry])=>sum+(entry.pixels?.data.byteLength||0),0);
 for(const [url,entry] of entries.sort((a,b)=>a[1].used-b[1].used)){
  if(decoded.size<=MAX_DECODED&&bytes<=MAX_PIXEL_BYTES)break;
  if(entry===current||entry.status==='loading')continue;
  bytes-=entry.pixels?.data.byteLength||0;decoded.delete(url);
 }
}
function canvas(width,height){
 let result;
 if(globalThis.document?.createElement)result=document.createElement('canvas');
 else if(globalThis.OffscreenCanvas)result=new OffscreenCanvas(width,height);
 else fail('Браузер не поддерживает подготовку изображения.');
 result.width=width;result.height=height;return result;
}
async function decodeBlob(blob){
 if(typeof globalThis.createImageBitmap==='function'){try{return await createImageBitmap(blob);}catch{fail('Изображение повреждено или не поддерживается браузером.');}}
 if(typeof globalThis.Image!=='function'||!globalThis.URL?.createObjectURL)fail('Браузер не поддерживает декодирование изображения.');
 const url=URL.createObjectURL(blob),image=new Image();
 try{return await new Promise((resolve,reject)=>{image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Не удалось декодировать изображение.'));image.src=url;});}
 finally{URL.revokeObjectURL(url);}
}
function decodedSize(image){return checkedDimensions(image.width||image.naturalWidth,image.height||image.naturalHeight);}
export async function ensureFieldImage(image){
 const record=normalizeFieldImage(image);if(!record)return null;
 let entry=decoded.get(record.dataUrl);if(entry){entry.used=++clock;if(entry.status==='ready')return entry.pixels;if(entry.status==='loading')return entry.promise;throw new Error(entry.error);}
 const info=validated.get(record);entry={info,status:'loading',pixels:null,error:null,used:++clock,promise:null};decoded.set(record.dataUrl,entry);
 entry.promise=(async()=>{
  let bitmap=null;
  try{
   bitmap=await decodeBlob(new Blob([info.bytes],{type:info.mime}));const {width,height}=decodedSize(bitmap);
   if(width!==record.pixelWidth||height!==record.pixelHeight)fail('Декодированный размер изображения не совпал с записанным. Загрузите исходный файл заново.');
   const surface=canvas(width,height),ctx=surface.getContext('2d',{willReadFrequently:true});if(!ctx)fail('Не удалось создать поверхность изображения.');
   ctx.drawImage(bitmap,0,0,width,height);const pixels=ctx.getImageData(0,0,width,height);
   if(!pixels?.data||pixels.data.length!==width*height*4)fail('Изображение не содержит корректных RGBA-пикселей.');
   entry.pixels={key:info.key,width,height,data:new Uint8ClampedArray(pixels.data)};entry.status='ready';trimDecoded(entry);return entry.pixels;
  }catch(error){entry.status='error';entry.error=error?.message||'Изображение повреждено или не поддерживается браузером.';trimDecoded(entry);throw new Error(entry.error);}
  finally{bitmap?.close?.();}
 })();
 return entry.promise;
}

function fieldSize(field={}){
 const circle=field.shape==='circle',width=Number(circle?field.diameter||field.width:field.width)||2.4,depth=circle?width:Number(field.depth)||2.4;
 return {width,depth,circle};
}
export function fieldImageUV(image,x,z){
 if(!image||!Number.isFinite(x)||!Number.isFinite(z)||![image.width,image.depth,image.x,image.z,image.rotation].every(Number.isFinite)||image.width<=0||image.depth<=0)return null;
 const dx=x-image.x,dz=z-image.z,c=Math.cos(image.rotation),s=Math.sin(image.rotation),u=(c*dx-s*dz)/image.width+.5,v=(s*dx+c*dz)/image.depth+.5;
 if(u< -1e-9||u>1+1e-9||v< -1e-9||v>1+1e-9)return null;return {u:clamp(u,0,1),v:clamp(v,0,1)};
}
export function sampleFieldImageReflectance(field,x,z,fallback=1){
 const image=field?.image;if(!image?.sensors||image.opacity<=0)return fallback;
 const size=fieldSize(field);if(size.circle?x*x+z*z>(size.width/2)**2:Math.abs(x)>size.width/2||Math.abs(z)>size.depth/2)return fallback;
 const uv=fieldImageUV(image,x,z),pixels=uv&&fieldImagePixels(image);if(!pixels)return fallback;
 const px=clamp(uv.u*pixels.width-.5,0,pixels.width-1),py=clamp(uv.v*pixels.height-.5,0,pixels.height-1),x0=Math.floor(px),y0=Math.floor(py),x1=Math.min(x0+1,pixels.width-1),y1=Math.min(y0+1,pixels.height-1),tx=px-x0,ty=py-y0;
 let alpha=0,value=0;
 for(const [cx,cy,weight] of [[x0,y0,(1-tx)*(1-ty)],[x1,y0,tx*(1-ty)],[x0,y1,(1-tx)*ty],[x1,y1,tx*ty]]){
  const i=(cy*pixels.width+cx)*4,a=pixels.data[i+3]/255*weight;alpha+=a;
  value+=(pixels.data[i]*.2126+pixels.data[i+1]*.7152+pixels.data[i+2]*.0722)/255*a;
 }
 return clamp(value*image.opacity+fallback*(1-alpha*image.opacity),0,1);
}
async function encode(surface,mime,quality){
 let blob;
 if(surface.convertToBlob)blob=await surface.convertToBlob({type:mime,quality});
 else if(surface.toBlob)blob=await new Promise(resolve=>surface.toBlob(resolve,mime,quality));
 else fail('Браузер не поддерживает сохранение подготовленного изображения.');
 if(!blob||!MIME.has(blob.type))fail('Не удалось сохранить подготовленное изображение.');
 const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return 'data:'+blob.type+';base64,'+btoa(binary);
}
export async function prepareFieldImageFile(file,field={}){
 if(!file||typeof file.arrayBuffer!=='function')fail('Выберите локальный файл PNG, JPEG или WebP.');
 if(!Number.isFinite(file.size)||file.size<=0||file.size>FIELD_IMAGE_LIMITS.fileBytes)fail('Размер исходного изображения должен быть не больше 8 МиБ.');
 if(file.type&&!MIME.has(file.type))fail('Поддерживаются только PNG, JPEG и WebP. SVG не принимается.');
 const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)fail('Размер прочитанного файла не совпал с исходным.');
 const header=readHeader(bytes);if(file.type&&file.type!==header.mime)fail('Тип файла не соответствует содержимому изображения.');
 if(Math.max(header.width/header.height,header.height/header.width)>240)fail('Изображение слишком вытянуто: обе стороны покрытия должны быть от 5 см до 12 м.');
 let bitmap=null;
 try{
  bitmap=await decodeBlob(new Blob([bytes],{type:header.mime}));const original=decodedSize(bitmap),size=fieldSize(field);
  const factor=Math.min(size.width/original.width,size.depth/original.height),width=original.width*factor,depth=original.height*factor;
  if(width<.05||depth<.05||width>12||depth>12)fail('Изображение слишком вытянуто для этого поля: обе стороны покрытия должны быть от 5 см до 12 м.');
  let scale=Math.min(1,FIELD_IMAGE_LIMITS.maxSide/Math.max(original.width,original.height)),dataUrl=null,pixelWidth=0,pixelHeight=0;
  for(let attempt=0;attempt<7&&!dataUrl;attempt++){
   pixelWidth=Math.max(1,Math.round(original.width*scale));pixelHeight=Math.max(1,Math.round(original.height*scale));const surface=canvas(pixelWidth,pixelHeight),ctx=surface.getContext('2d');if(!ctx)fail('Не удалось создать поверхность изображения.');
   ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(bitmap,0,0,pixelWidth,pixelHeight);
   const candidates=[['image/png',undefined],['image/webp',.92],['image/webp',.82]];
   for(const [mime,quality] of candidates){const encoded=await encode(surface,mime,quality);if(encoded.length<=FIELD_IMAGE_LIMITS.dataUrlBytes){dataUrl=encoded;break;}}
   scale*=.78;
  }
  if(!dataUrl)fail('Не удалось уменьшить изображение до 1,2 МиБ. Выберите более простой или меньший рисунок.');
  const safeName=String(file.name||'Покрытие поля').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,80)||'Покрытие поля';
  const normalizedFit=Math.min(size.width/pixelWidth,size.depth/pixelHeight);
  const record=normalizeFieldImage({version:1,name:safeName,dataUrl,pixelWidth,pixelHeight,width:pixelWidth*normalizedFit,depth:pixelHeight*normalizedFit,x:0,z:0,rotation:0,opacity:1,sensors:true,projection:'surface'});
  // The encoded image may be WebP. Decode the saved bytes, rather than reuse
  // source pixels, so rendering and sensing agree after a save/load round trip.
  await ensureFieldImage(record);return record;
 }finally{bitmap?.close?.();}
}

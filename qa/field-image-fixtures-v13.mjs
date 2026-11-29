import {deflateSync,inflateSync} from 'node:zlib';

const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
const crc=bytes=>{let value=0xffffffff;for(const byte of bytes)value=table[(value^byte)&255]^(value>>>8);return(value^0xffffffff)>>>0;};
function chunk(name,data){const type=Buffer.from(name),out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);type.copy(out,4);Buffer.from(data).copy(out,8);out.writeUInt32BE(crc(out.subarray(4,-4)),out.length-4);return out;}
export function pngBytes(width,height,pixels){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const scan=Buffer.alloc(height*(width*4+1));for(let y=0;y<height;y++)Buffer.from(pixels.subarray(y*width*4,(y+1)*width*4)).copy(scan,y*(width*4+1)+1);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
}
export function imageFixture({width=2,height=2,pixels,metres=1,name='fixture.png',...changes}={}){
 const data=Uint8ClampedArray.from(pixels||[0,0,0,255,255,255,255,255,255,0,0,255,0,0,255,128]);
 if(data.length!==width*height*4)throw Error('RGBA fixture length');
 return {version:1,name,dataUrl:'data:image/png;base64,'+pngBytes(width,height,data).toString('base64'),pixelWidth:width,pixelHeight:height,width:metres,depth:metres*height/width,x:0,z:0,rotation:0,opacity:1,sensors:true,...changes};
}
function decodePNG(bytes){
 const b=Buffer.from(bytes);if(!b.subarray(1,4).equals(Buffer.from('PNG')))throw Error('Mock decoder accepts test PNG only');
 const width=b.readUInt32BE(16),height=b.readUInt32BE(20),parts=[];let p=8;
 while(p+12<=b.length){const size=b.readUInt32BE(p),type=b.toString('ascii',p+4,p+8);if(type==='IDAT')parts.push(b.subarray(p+8,p+8+size));p+=size+12;}
 const raw=inflateSync(Buffer.concat(parts)),data=new Uint8ClampedArray(width*height*4);if(raw.length!==height*(width*4+1))throw Error('Invalid fixture pixels');
 for(let y=0;y<height;y++){if(raw[y*(width*4+1)]!==0)throw Error('Unsupported test PNG filter');data.set(raw.subarray(y*(width*4+1)+1,(y+1)*(width*4+1)),y*width*4);}
 return {width,height,data};
}

/** Node tests exercise real PNG bytes, validation and async public decode/cache
 * APIs. Only the browser's image decoder/canvas primitives are substituted. */
export function mockCanvasDecoder({failDecode=false,onDecode,encodePadding=0}={}){
 const descriptors=Object.fromEntries(['document','createImageBitmap'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const stats={decoded:0,closed:0,canvases:0,encoded:0};
 class Canvas{
  constructor(){this.width=0;this.height=0;this.data=null;stats.canvases++;}
  getContext(type){if(type!=='2d')return null;const self=this;return{
   drawImage(source,dx,dy,width,height){
    self.data=new Uint8ClampedArray(self.width*self.height*4);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
     const sx=Math.min(source.width-1,Math.floor((x+.5)/width*source.width)),sy=Math.min(source.height-1,Math.floor((y+.5)/height*source.height));
     self.data.set(source.data.subarray((sy*source.width+sx)*4,(sy*source.width+sx)*4+4),((y+dy)*self.width+x+dx)*4);
    }
   },
   getImageData(){return {width:self.width,height:self.height,data:self.data||new Uint8ClampedArray(self.width*self.height*4)};},
   createImageData(width,height){return {width,height,data:new Uint8ClampedArray(width*height*4)};},
   putImageData(image){self.data=new Uint8ClampedArray(image.data);}
  };}
  toBlob(callback){stats.encoded++;const data=pngBytes(this.width,this.height,this.data);callback(new Blob(encodePadding?[data,new Uint8Array(encodePadding)]:[data],{type:'image/png'}));}
 }
 globalThis.document={createElement:type=>{if(type!=='canvas')throw Error('Unexpected element '+type);return new Canvas();}};
 globalThis.createImageBitmap=async blob=>{stats.decoded++;await onDecode?.();if(failDecode)throw Error('Mock decoder failure');const value=decodePNG(await blob.arrayBuffer());return {...value,close(){stats.closed++;}};};
 return {stats,restore(){for(const [key,value] of Object.entries(descriptors)){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}}};
}

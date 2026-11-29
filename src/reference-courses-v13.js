/** Editable reconstructions of the four supplied course references. Units: metres. */
const INK='#252d3d',STEP=.012;
const xy=(x,z)=>[x,z];
const distance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

/** Analytic arcs retain their radius; cubic traces are sampled by arc length. */
class Path {
 constructor(start){this.points=[[...start]];}
 point(p){if(distance(this.points.at(-1),p)>1e-10)this.points.push([...p]);return this;}
 line(end){const start=this.points.at(-1),count=Math.max(1,Math.ceil(distance(start,end)/STEP));for(let i=1;i<=count;i++)this.point([start[0]+(end[0]-start[0])*i/count,start[1]+(end[1]-start[1])*i/count]);return this;}
 arc(center,radius,from,to){const count=Math.max(1,Math.ceil(Math.abs(to-from)*radius/STEP));for(let i=1;i<=count;i++){const angle=from+(to-from)*i/count;this.point([center[0]+radius*Math.cos(angle),center[1]+radius*Math.sin(angle)]);}return this;}
 cubic(c1,c2,end){
  const start=this.points.at(-1),controlLength=distance(start,c1)+distance(c1,c2)+distance(c2,end),count=Math.max(32,Math.ceil(controlLength/(STEP/4))),dense=[start],lengths=[0];
  for(let i=1;i<=count;i++){const t=i/count,s=1-t,p=[s*s*s*start[0]+3*s*s*t*c1[0]+3*s*t*t*c2[0]+t*t*t*end[0],s*s*s*start[1]+3*s*s*t*c1[1]+3*s*t*t*c2[1]+t*t*t*end[1]];dense.push(p);lengths.push(lengths.at(-1)+distance(dense.at(-2),p));}
  const length=lengths.at(-1),samples=Math.max(1,Math.ceil(length/STEP));let cursor=1;
  for(let i=1;i<samples;i++){const target=length*i/samples;while(lengths[cursor]<target)cursor++;const a=dense[cursor-1],b=dense[cursor],t=(target-lengths[cursor-1])/(lengths[cursor]-lengths[cursor-1]);this.point([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}return this.point(end);
 }
 close(){const start=this.points[0];if(distance(start,this.points.at(-1))<1e-9)this.points[this.points.length-1]=[...start];else this.line(start);return this.points;}
}

export const REFERENCE_COURSE_SPECS=Object.freeze({
 's-line':Object.freeze({width:3.8,depth:2.4,lineWidth:.05,scale:'dimensioned-reference',minimumRadius:.3,outerRadius:.45}),
 'short-track':Object.freeze({width:3.6,depth:1.8,lineWidth:.025,scale:'chosen'}),
 'modular-course':Object.freeze({width:1.8,depth:3,lineWidth:.025,scale:'chosen',cell:.3}),
 'line-network':Object.freeze({width:3.6,depth:1.8,lineWidth:.025,scale:'chosen'})
});

/**
 * Tangent circular construction of the dimensioned S reference. The board and
 * 325 mm outer margin, 300/450 mm radii and 50 mm line are retained. Unlabelled
 * joint angles are reconstructed, so this is not a claim of original CAD.
 */
export function createSReferencePoints(){
 const joint=1.186,theta=.67,c0=xy(-.975,-.575),c1=xy(c0[0]+.6*Math.cos(joint),c0[1]+.6*Math.sin(joint));
 const exit=xy(c1[0]+.3*Math.cos(theta),c1[1]+.3*Math.sin(theta)),direction=xy(Math.sin(theta),-Math.cos(theta));
 const tangentZ=-.425+.45*Math.sin(theta-Math.PI),run=(tangentZ-exit[1])/direction[1],tangent=xy(exit[0]+direction[0]*run,tangentZ),cornerX=tangent[0]-.45*Math.cos(theta-Math.PI);
 const first=new Path(xy(-1.575,0)).line(xy(-1.575,-.425)).arc(xy(-1.125,-.425),.45,Math.PI,Math.PI*1.5)
  .line(xy(-.975,-.875)).arc(c0,.3,-Math.PI/2,joint).arc(c1,.3,joint-Math.PI,theta-Math.PI*2)
  .line(tangent).arc(xy(cornerX,-.425),.45,theta-Math.PI,-Math.PI/2).line(xy(1.125,-.875))
  .arc(xy(1.125,-.425),.45,-Math.PI/2,0).line(xy(1.575,0)).points;
 const points=[...first,...first.slice(1).map(([x,z])=>[-x,-z])];points[points.length-1]=[...points[0]];return points;
}

function pixelPath(start,convert){const path=new Path(convert(...start));return {path,line:p=>(path.line(convert(...p)),path),cubic:(a,b,c)=>(path.cubic(convert(...a),convert(...b),convert(...c)),path)};}

export function createShortTrackPoints(){
 const convert=(x,z)=>xy((x-500)*.0036,(z-250)*.0036),{path,cubic}=pixelPath([500,58],convert);
 cubic([860,58],[941,58],[941,263]);cubic([941,427],[859,468],[704,468]);
 cubic([586,468],[568,454],[496,382]);cubic([430,316],[424,299],[363,314]);
 cubic([250,342],[158,332],[158,265]);cubic([158,177],[335,165],[496,165]);
 cubic([661,165],[834,177],[834,265]);cubic([834,332],[742,342],[629,314]);
 cubic([568,299],[562,316],[496,382]);cubic([424,454],[406,468],[288,468]);
 cubic([133,468],[51,427],[51,263]);cubic([51,58],[140,58],[500,58]);
 return path.close();
}

export function createModularCoursePoints(){
 // Two one-cell lateral meanders sit beyond the ramp. Each comprises two
 // tangent 60° arcs, all R300, so the upper half resembles the supplied sketch
 // without introducing an ambiguous crossing or a small-radius corner.
 const bendZ=-.15-.3*Math.sqrt(3);
 return new Path(xy(-.6,1.3)).line(xy(-.6,-.15))
  .arc(xy(-.3,-.15),.3,Math.PI,Math.PI*4/3).arc(xy(-.6,bendZ),.3,Math.PI/3,0)
  .line(xy(-.3,-.9)).arc(xy(0,-.9),.3,Math.PI,Math.PI*2).line(xy(.3,bendZ))
  .arc(xy(0,bendZ),.3,0,Math.PI/3).arc(xy(.3,-.15),.3,Math.PI*4/3,Math.PI)
  .line(xy(0,.9)).arc(xy(.3,.9),.3,Math.PI,0).line(xy(.6,-1.35)).points;
}

/** Shared junction vertices make the branch graph real, not a decorative bitmap. */
export function createLineNetworkMarks(){
 const convert=(x,z)=>xy((x-200)*.01,(z-100)*.01),first=pixelPath([56,163],convert),a=first.path;
 first.line([56,142]);first.cubic([56,130],[64,121],[77,121]);first.line([97,121]);first.line([118,121]);
 first.cubic([126,121],[130,112],[136,112]);first.cubic([143,112],[148,126],[155,126]);
 first.cubic([162,126],[168,112],[176,112]);first.cubic([184,112],[190,121],[198,121]);
 first.line([221,121]);first.line([240,121]);first.cubic([255,121],[260,132],[261,144]);
 first.cubic([261,154],[269,163],[283,163]);first.line([303,163]);first.line([303,121]);first.line([303,80]);
 first.cubic([303,40],[299,33],[283,33]);first.cubic([272,33],[273,43],[270,56]);
 first.cubic([266,68],[252,80],[241,80]);first.line([221,80]);first.line([179,80]);first.line([179,39]);
 const second=pixelPath([97,121],convert);
 second.line([97,102]);second.cubic([97,88],[109,80],[120,79]);second.cubic([132,78],[137,69],[138,55]);
 second.cubic([139,45],[146,39],[159,39]);second.line([179,39]);second.line([200,39]);
 second.cubic([211,39],[221,46],[221,61]);second.line([221,80]);second.line([221,121]);second.line([221,163]);second.line([116,163]);
 second.cubic([103,163],[97,151],[97,137]);second.line([97,121]);
 const line=(id,points,extra={})=>({id,points,width:.025,color:INK,...extra});
 return [line('network-main',a.points,{role:'route'}),line('network-loop',second.path.close(),{role:'route',closed:true}),
  line('network-exit',new Path(convert(303,121)).line(convert(343,121)).points,{role:'route'}),
  line('network-start-bar',[convert(35,163),convert(76,163)],{role:'start-bar'}),
  line('network-finish-bar',[convert(343,101),convert(343,141)],{role:'finish-bar'})];
}

function poseAtDistance(points,target){
 let walked=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],length=distance(a,b);if(walked+length>=target||i===points.length-1){const t=Math.min(1,Math.max(0,(target-walked)/length));return {x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,yaw:Math.atan2(-(b[0]-a[0]),-(b[1]-a[1]))};}walked+=length;}
 return {x:points[0][0],z:points[0][1],yaw:0};
}
const pathLength=points=>points.slice(1).reduce((sum,p,i)=>sum+distance(points[i],p),0);

/** makeObject is injected to keep this geometry module independent of the catalogue. */
export function createReferenceCourseV13(id,makeObject,{seed=1}={}){
 const spec=REFERENCE_COURSE_SPECS[id];if(!spec)return null;
 const serial=(Number(seed)>>>0)||1,field={width:spec.width,depth:spec.depth,shape:'rectangle',border:false,color:'#f6f5ee',preset:id,seed:serial,presetSeed:serial,tileSize:.3,gridStep:.3,lineWidth:spec.lineWidth,lineColor:INK,start:{x:0,z:0,yaw:0},checkpointOrder:true,stopAtFinish:true},objects=[];
 let lines=[],program={pattern:'line',speed:24,avoid:false};
 const add=(variant,name,x,z,extra={})=>{const object=makeObject(variant,name,{x,z,...extra});objects.push(object);return object;};
 const zone=(kind,name,pose,extra={})=>add('zone-'+kind,name,pose.x,pose.z,{width:.18,depth:.18,direction:pose.yaw??null,...extra});
 if(id==='s-line'){
  const points=createSReferencePoints(),length=pathLength(points);field.start={x:-1.575,z:0,yaw:0};
  lines=[{id:'s-line',points,width:.05,color:INK,closed:true,role:'route'}];
  zone('start','s-start',field.start,{width:.16,depth:.16});
  for(let i=1;i<=4;i++)zone('checkpoint','s-cp'+i,poseAtDistance(points,length*i/5),{direction:null,sequence:i,width:.19,depth:.19});
  zone('finish','s-finish',{x:-1.575,z:.27,yaw:0},{width:.16,depth:.16});
  field.courseSource='https://www.laplandiya.org/uploads/pages/6634/files/1633528353-polozhenie-robototehnicheskij-turnir.pdf';
  field.courseNote='S-линия по присланному размерному чертежу: поле 3,8 × 2,4 м, линия 50 мм, дуги R300/R450 и отступ 325 мм. Касательная векторная реконструкция; не исходный CAD. Четыре зоны и финиш после круга.';
 }else if(id==='short-track'){
  const points=createShortTrackPoints(),length=pathLength(points);field.start=poseAtDistance(points,.22);
  lines=[{id:'short-track-loop',points,width:.025,color:INK,closed:true,role:'route'},
   {id:'short-track-start-bar',points:[xy(-.0144,-.8064),xy(-.0144,-.1728)],width:.025,color:INK,role:'start-bar'}];
  zone('start','short-start',field.start,{width:.16,depth:.16});
  for(let i=1;i<=8;i++)zone('checkpoint','short-cp'+i,poseAtDistance(points,length*i/9),{direction:null,sequence:i});
  zone('finish','short-finish',poseAtDistance(points,.0456),{width:.12,depth:.12});
  field.courseNote='Редактируемая реконструкция присланного поля «Шорт-трек»: замкнутая петля, центральное пересечение, восемь круглых контрольных зон и поперечная черта. Финиш принимается только после полного маршрута. Масштаб 3,6 × 1,8 м и линия 25 мм выбраны здесь; не паспорт производителя. Пересечения требуют настройки программы.';
  program={pattern:'line',speed:18,avoid:false};
 }else if(id==='modular-course'){
  field.start={x:-.6,z:1.2,yaw:0};const points=createModularCoursePoints();lines=[{id:'modular-route',points,width:.025,color:INK,role:'route'}];
  add('ramp-30','modular-climb',-.6,.6,{locked:true,height:.012});add('platform-30','modular-platform',-.6,.3,{locked:true,height:.012});
  add('ramp-30','modular-descent',-.6,0,{locked:true,height:.012,rotation:Math.PI});add('arch-garage','modular-arch',.6,-.3,{locked:true,width:.3,depth:.18,height:.26});
  zone('start','modular-start',field.start);zone('checkpoint','modular-cp1',{x:-.6,z:.3,yaw:0},{sequence:1});
  zone('checkpoint','modular-cp2',{x:0,z:-1.2,yaw:-Math.PI/2},{sequence:2});zone('checkpoint','modular-cp3',{x:.3,z:1.2,yaw:-Math.PI/2},{sequence:3});
  zone('finish','modular-finish',{x:.6,z:-1.25,yaw:0});
  field.courseNote='Маршрут по присланному эскизу: выбранное поле 1,8 × 3 м, клетка 30 см, плавные меандры и развороты R300, горка 12 мм для штатных датчиков линии и проезд под аркой. Высота изменяется. Заезд, подиум и съезд — настоящие предметы, разметка идёт по рельефу.';
  program={pattern:'line',speed:20,avoid:false};
 }else if(id==='line-network'){
  lines=createLineNetworkMarks();field.start={x:-1.44,z:.57,yaw:0};field.checkpointOrder=false;
  zone('start','network-start',field.start,{width:.16,depth:.16});
  zone('checkpoint','network-cp1',{x:-.42,z:-.61},{sequence:1});zone('checkpoint','network-cp2',{x:.21,z:.50},{sequence:2});
  zone('checkpoint','network-cp3',{x:1.03,z:-.1},{sequence:3});zone('finish','network-finish',{x:1.37,z:.21,yaw:-Math.PI/2},{width:.16,depth:.16});
  field.courseNote='Векторная реконструкция присланной линии Hello Robot: волна, замкнутая петля, Т-развилки и перекрёстки. Выбранный масштаб 3,6 × 1,8 м, линия 25 мм. Зоны можно проходить в любом порядке; выбор ветвей требует своей программы.';
  program={pattern:'line',speed:18,avoid:false};
 }
 return {field,objects,lines,program};
}

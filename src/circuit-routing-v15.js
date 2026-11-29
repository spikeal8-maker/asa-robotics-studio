const STEP=8,PADDING=6,ESCAPE=18;
const inside=(p,c,padding=0)=>p[0]>c.x-padding&&p[0]<c.x+c.w+padding&&p[1]>c.y-padding&&p[1]<c.y+c.h+padding;
function port(point,components,owners){
  const component=components.find(c=>owners.includes(c.id)&&inside(point,c,1))||components.find(c=>inside(point,c,1));
  if(!component)return {point:[...point],component:null};
  const distances=[point[1]-component.y,component.x+component.w-point[0],component.y+component.h-point[1],point[0]-component.x],side=distances.indexOf(Math.min(...distances));
  const result=[...point];if(side===0)result[1]=component.y-ESCAPE;else if(side===1)result[0]=component.x+component.w+ESCAPE;else if(side===2)result[1]=component.y+component.h+ESCAPE;else result[0]=component.x-ESCAPE;
  return {point:result,component,side};
}
function compact(points){
  const out=[];for(const p of points){const last=out.at(-1);if(last&&Math.abs(last[0]-p[0])<1e-6&&Math.abs(last[1]-p[1])<1e-6)continue;const prev=out.at(-2);if(prev&&((prev[0]===last[0]&&last[0]===p[0])||(prev[1]===last[1]&&last[1]===p[1])))out.pop();out.push(p);}return out;
}
class MinHeap{
  constructor(){this.items=[];}push(item){const a=this.items;let i=a.length;a.push(item);while(i>0){const p=(i-1)>>1;if(a[p].cost<=item.cost)break;a[i]=a[p];i=p;}a[i]=item;}
  pop(){const a=this.items,first=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1].cost<a[c].cost)c++;if(last.cost<=a[c].cost)break;a[i]=a[c];i=c;}a[i]=last;}return first;}
}

/** Route only outside component bodies; exact terminal coordinates and the
 * logical netlist never change. Shared power nets can share a trunk, while
 * unrelated signals prefer separate lanes. A white crossing gap in the SVG
 * indicates an unconnected crossover, not a junction. */
export function routeCircuitWiresV15(components,wires,{width=1040,height=750}={}){
  const cols=Math.floor(width/STEP)+1,rows=Math.floor(height/STEP)+1,count=cols*rows,blocked=new Uint8Array(count),used=new Map(),junctions=new Map();
  const point=id=>[(id%cols)*STEP,Math.floor(id/cols)*STEP],grid=p=>Math.max(1,Math.min(rows-2,Math.round(p[1]/STEP)))*cols+Math.max(1,Math.min(cols-2,Math.round(p[0]/STEP)));
  for(let y=1;y<rows-1;y++)for(let x=1;x<cols-1;x++)if(components.some(c=>inside([x*STEP,y*STEP],c,PADDING)))blocked[y*cols+x]=1;
  const edgeKey=(a,b)=>a<b?a+':'+b:b+':'+a;
  const route=(start,end,net)=>{
    const distance=new Float64Array(count);distance.fill(Infinity);distance[start]=0;
    const previous=new Int32Array(count);previous.fill(-1);const closed=new Uint8Array(count),heap=new MinHeap(),endPoint=point(end),h=id=>{const p=point(id);return(Math.abs(p[0]-endPoint[0])+Math.abs(p[1]-endPoint[1]))/STEP;};heap.push({id:start,cost:h(start)});
    while(heap.items.length){const current=heap.pop().id;if(closed[current])continue;if(current===end)break;closed[current]=1;
      const x=current%cols,y=Math.floor(current/cols);
      for(const next of [x>1?current-1:-1,x<cols-2?current+1:-1,y>1?current-cols:-1,y<rows-2?current+cols:-1]){
        if(next<0||closed[next]||(blocked[next]&&next!==end))continue;
        const owner=used.get(edgeKey(current,next)),same=owner?.has(net),bend=(previous[current]>=0&&(current-previous[current])!==(next-current)) ? .4 : 0;
        const score=distance[current]+1+bend+(owner&&!same?8:0)+(junctions.has(next)&&!junctions.get(next).has(net)?1.8:0);
        if(score>=distance[next])continue;distance[next]=score;previous[next]=current;heap.push({id:next,cost:score+h(next)});
      }
    }
    if(!Number.isFinite(distance[end]))return null;
    const path=[];let cursor=end;while(cursor>=0){path.push(cursor);if(cursor===start)break;cursor=previous[cursor];}path.reverse();
    for(let i=0;i<path.length;i++){const id=path[i];if(!junctions.has(id))junctions.set(id,new Set());junctions.get(id).add(net);if(i){const key=edgeKey(path[i-1],id);if(!used.has(key))used.set(key,new Set());used.get(key).add(net);}}
    return path.map(point);
  };
  return wires.map(wire=>{
    const a=port(wire.from,components,wire.owners||[]),b=port(wire.to,components,wire.owners||[]),start=grid(a.point),end=grid(b.point),net=wire.net||wire.id,path=route(start,end,net);
    if(!path)return {...wire,routingWarning:true};
    const p0=point(start),p1=point(end),first=a.side===0||a.side===2?[a.point[0],p0[1]]:[p0[0],a.point[1]],last=b.side===0||b.side===2?[b.point[0],p1[1]]:[p1[0],b.point[1]];
    const points=compact([wire.from,a.point,first,p0,...path,p1,last,b.point,wire.to]);
    return {...wire,via:points.slice(1,-1),fromComponent:a.component?.id,toComponent:b.component?.id,fromPortSide:a.side,toPortSide:b.side};
  });
}

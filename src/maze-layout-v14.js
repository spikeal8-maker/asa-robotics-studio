/** Reproducible 30 cm mazes. Cell centres are grid-cell centres (i × 30 cm),
 * wall axes lie on the visible grid lines ((i + 1/2) × 30 cm). */
const VARIANT_SALTS=[0x593b,0x149a7,0x2a9cf,0x3c675,0x4e3d1];
function randomFrom(seed){let value=(Number(seed)>>>0)||1;return()=>{value+=0x6D2B79F5;let t=value;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function candidate(random,cols,rows){
 const entry=(rows-1)*cols,exit=cols-1,cells=Array.from({length:cols*rows},()=>[true,true,true,true]),visited=new Set([entry]),stack=[entry],passages=[],adj=Array.from({length:cols*rows},()=>[]);
 while(stack.length){
  const at=stack.at(-1),x=at%cols,z=Math.floor(at/cols),neighbours=[[x,z-1,0,2],[x+1,z,1,3],[x,z+1,2,0],[x-1,z,3,1]].filter(([nx,nz])=>nx>=0&&nx<cols&&nz>=0&&nz<rows&&!visited.has(nz*cols+nx));
  if(!neighbours.length){stack.pop();continue;}
  const [nx,nz,d,opposite]=neighbours[Math.floor(random()*neighbours.length)],next=nz*cols+nx;
  cells[at][d]=false;cells[next][opposite]=false;visited.add(next);stack.push(next);passages.push([at,next]);adj[at].push(next);adj[next].push(at);
 }
 const queue=[entry],parents=new Map([[entry,null]]);for(let i=0;i<queue.length&&!parents.has(exit);i++)for(const next of adj[queue[i]])if(!parents.has(next)){parents.set(next,queue[i]);queue.push(next);}
 const path=[];for(let at=exit;at!==null;at=parents.get(at))path.push(at);path.reverse();
 let turns=0;for(let i=2;i<path.length;i++)if(path[i]-path[i-1]!==path[i-1]-path[i-2])turns++;
 cells[entry][2]=false;cells[exit][0]=false;
 return {cells,passages,path,entry,exit,turns,deadEnds:adj.filter(next=>next.length===1).length};
}

export function createMazeLayoutV14(variant=1,seed=1){
 const number=Math.max(1,Math.min(5,Math.round(Number(variant)||1))),cols=7,rows=7,cell=.3,random=randomFrom((Number(seed)>>>0)^VARIANT_SALTS[number-1]);
 const desiredLength=[29,33,37,41,45][number-1];let chosen=null,best=Infinity;
 // Select a route with bends and side branches, instead of returning the first
 // accidentally short DFS path. The bounded search is deterministic and cheap.
 for(let i=0;i<64;i++){
  const maze=candidate(random,cols,rows),score=Math.abs(maze.path.length-desiredLength)*4+Math.max(0,14-maze.turns)*3-maze.deadEnds*.08;
  if(score<best){best=score;chosen=maze;}
 }
 const center=id=>[(id%cols-(cols-1)/2)*cell,(Math.floor(id/cols)-(rows-1)/2)*cell],walls=[];
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const at=row*cols+col,[x,z]=center(at),c=chosen.cells[at];
  if(c[0])walls.push({x,z:z-cell/2,rotation:0});
  if(c[3])walls.push({x:x-cell/2,z,rotation:Math.PI/2});
  if(row===rows-1&&c[2])walls.push({x,z:z+cell/2,rotation:0});
  if(col===cols-1&&c[1])walls.push({x:x+cell/2,z,rotation:Math.PI/2});
 }
 const {cells,...graph}=chosen;
 return {variant:number,cols,rows,cell,...graph,walls,centres:Array.from({length:cols*rows},(_,i)=>center(i))};
}

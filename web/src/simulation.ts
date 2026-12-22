import { DEFAULT_VEHICLE, VEHICLE_MODELS, getVehicleSpec, type VehicleModelId } from './vehicles';
import type { RoadWidthId } from './road-widths';
import { ParkingReplay } from './replay';
export const CAR = VEHICLE_MODELS.sedan;
export const STEP = 1 / 60;
export const CREEP_SPEED_KMH = 0.8;
export const COAST_DECELERATION = 2;
export type Point = { x: number; y: number };
export type Rect = Point & { length: number; width: number; heading: number; id?: string };
export type Vehicle = Point & { heading: number; speed: number; steering: number; gear: 'D' | 'R'; modelId: VehicleModelId };
export type Input = {
  drive: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  center: boolean;
  steeringTarget?: number;
  creep?: boolean;
};
export const emptyInput = (): Input => ({ drive: false, brake: false, left: false, right: false, center: false });
export type Boundary = Rect & { id: string; entry?: boolean };
export type Obstacle = Rect & { id: string; kind: 'car' | 'curb' | 'wall'; color?: string; height?: number };
export type ParkingSide = 'left' | 'right';
export type ParkingProject = 'parallel' | 'reverse-bay';
export type ScenarioId = `${ParkingProject}-${ParkingSide}`;
export type CurbExercise = 'tail-out' | 'parallel-far';
export const parkingSideLabel = { left: '左侧', right: '右侧' } as const;

export type Scenario = {
  id: ScenarioId; project: ParkingProject; side: ParkingSide;
  title: string; short: string; english: string; description: string;
  spawn: Point & { heading: number }; target: Rect; obstacles: Obstacle[]; boundaries: Boundary[];
  view: { minX: number; maxX: number; minY: number; maxY: number }; tips: { title: string; text: string }[];
  road?:{preset:RoadWidthId;width:number;entryY:number;nearbyCars:boolean};
  curbExercise?: CurbExercise;
};

export function normalizeAngle(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)); }
export function approach(value: number, target: number, amount: number) { return value < target ? Math.min(value + amount, target) : Math.max(value - amount, target); }
export function carRect(v: Vehicle): Rect { const spec=getVehicleSpec(v.modelId);return { x: v.x + spec.centerOffset * Math.cos(v.heading), y: v.y + spec.centerOffset * Math.sin(v.heading), length: spec.length, width: spec.width, heading: v.heading }; }
export function corners(r: Rect): Point[] {
  const c = Math.cos(r.heading), s = Math.sin(r.heading);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) => ({ x: r.x + a * r.length / 2 * c - b * r.width / 2 * s, y: r.y + a * r.length / 2 * s + b * r.width / 2 * c }));
}
export function intersects(a: Rect, b: Rect, padding = 0): boolean {
  // Test the separating axes using projected half-extents without allocating corners.
  const dx = b.x - a.x, dy = b.y - a.y;
  const ac = Math.cos(a.heading), as = Math.sin(a.heading);
  const bc = Math.cos(b.heading), bs = Math.sin(b.heading);
  const parallel = Math.abs(ac * bc + as * bs), perpendicular = Math.abs(ac * bs - as * bc);
  const al = a.length / 2, aw = a.width / 2, bl = b.length / 2, bw = b.width / 2;
  return Math.abs(dx * ac + dy * as) <= al + bl * parallel + bw * perpendicular + padding &&
    Math.abs(-dx * as + dy * ac) <= aw + bl * perpendicular + bw * parallel + padding &&
    Math.abs(dx * bc + dy * bs) <= bl + al * parallel + aw * perpendicular + padding &&
    Math.abs(-dx * bs + dy * bc) <= bw + al * perpendicular + aw * parallel + padding;
}
function segmentDistance(p: Point, a: Point, b: Point) {
  const q=projectToSegment(p,a,b);
  return Math.hypot(p.x-q.x,p.y-q.y);
}
function projectToSegment(p:Point,a:Point,b:Point):Point {
  const dx=b.x-a.x, dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
  return {x:a.x+t*dx,y:a.y+t*dy};
}
export type CollisionContact={obstacleId:string;point:Point;vehiclePoint:Point;obstaclePoint:Point;part:string};
/** Nearest boundary pair at the last legal pose, including corner/edge contacts. */
export function collisionContact(body:Rect,obstacle:Obstacle):CollisionContact {
  const ac=corners(body),bc=corners(obstacle);
  let minimum=Infinity,pairs:{a:Point;b:Point}[]=[];
  const add=(a:Point,b:Point)=>{
    const d=Math.hypot(a.x-b.x,a.y-b.y);
    if(d<minimum-1e-7){minimum=d;pairs=[{a,b}];}
    else if(Math.abs(d-minimum)<1e-7)pairs.push({a,b});
  };
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    add(ac[i],projectToSegment(ac[i],bc[j],bc[(j+1)%4]));
    add(projectToSegment(bc[i],ac[j],ac[(j+1)%4]),bc[i]);
  }
  const average=(side:'a'|'b'):Point=>({x:pairs.reduce((n,p)=>n+p[side].x,0)/pairs.length,y:pairs.reduce((n,p)=>n+p[side].y,0)/pairs.length});
  const vehiclePoint=average('a'),obstaclePoint=average('b');
  const dx=vehiclePoint.x-body.x,dy=vehiclePoint.y-body.y,c=Math.cos(body.heading),s=Math.sin(body.heading);
  const x=(dx*c+dy*s)/(body.length/2),y=(-dx*s+dy*c)/(body.width/2);
  const part=Math.abs(x)>.65?(Math.abs(y)>.65?`${y>0?'左':'右'}${x>0?'前':'后'}角`:x>0?'车头':'车尾'):y>0?'车身左侧':'车身右侧';
  return {obstacleId:obstacle.id,point:{x:(vehiclePoint.x+obstaclePoint.x)/2,y:(vehiclePoint.y+obstaclePoint.y)/2},vehiclePoint,obstaclePoint,part};
}
/** Exact translation clearance of the whole footprint along one body axis. */
export function directionalClearance(body:Rect,obstacles:readonly Obstacle[],direction:Point):number {
  const ac=corners(body);
  return obstacles.reduce((nearest,obstacle)=>{
    const bc=corners(obstacle);let enter=0,leave=Infinity;
    for(const angle of [body.heading,body.heading+Math.PI/2,obstacle.heading,obstacle.heading+Math.PI/2]){
      const c=Math.cos(angle),s=Math.sin(angle),a=ac.map(p=>p.x*c+p.y*s),b=bc.map(p=>p.x*c+p.y*s);
      const speed=direction.x*c+direction.y*s,low=Math.min(...b)-Math.max(...a),high=Math.max(...b)-Math.min(...a);
      if(Math.abs(speed)<1e-10){if(low>1e-8||high< -1e-8)return nearest;continue;}
      const t1=low/speed,t2=high/speed;enter=Math.max(enter,Math.min(t1,t2));leave=Math.min(leave,Math.max(t1,t2));
      if(leave<enter-1e-8)return nearest;
    }
    return leave>=enter-1e-8?Math.min(nearest,Math.max(0,enter)):nearest;
  },Infinity);
}
export function parkingClearances(body:Rect,target:Rect,obstacles:readonly Obstacle[]){
  const c=Math.cos(target.heading),s=Math.sin(target.heading),local=corners(body).map(p=>({x:(p.x-target.x)*c+(p.y-target.y)*s,y:-(p.x-target.x)*s+(p.y-target.y)*c}));
  const heading={x:Math.cos(body.heading),y:Math.sin(body.heading)};
  return {
    front:directionalClearance(body,obstacles,heading),rear:directionalClearance(body,obstacles,{x:-heading.x,y:-heading.y}),
    left:target.width/2-Math.max(...local.map(p=>p.y)),right:Math.min(...local.map(p=>p.y))+target.width/2,
  };
}
export function rectDistance(a: Rect, b: Rect) {
  if(intersects(a,b)) return 0;
  const ac=corners(a),bc=corners(b);
  let distance=Infinity;
  for(let i=0;i<4;i++) for(let j=0;j<4;j++) distance=Math.min(distance,segmentDistance(ac[i],bc[j],bc[(j+1)%4]),segmentDistance(bc[i],ac[j],ac[(j+1)%4]));
  return distance;
}
export function isInside(body: Rect, target: Rect, margin=0.05) {
  const c=Math.cos(target.heading),s=Math.sin(target.heading);
  return corners(body).every(p=>Math.abs((p.x-target.x)*c+(p.y-target.y)*s)<=target.length/2-margin+1e-8 && Math.abs(-(p.x-target.x)*s+(p.y-target.y)*c)<=target.width/2-margin+1e-8);
}
export function integrate(v: Vehicle, input: Input, dt: number): Vehicle {
  const next={...v};
  const spec=getVehicleSpec(v.modelId);
  const steeringRate=Math.PI/3;
  if(input.center) next.steering=approach(v.steering,0,steeringRate*dt);
  else if(input.left!==input.right) next.steering=Math.max(-spec.maxSteering,Math.min(spec.maxSteering,v.steering+(input.left?1:-1)*steeringRate*dt));
  else if(!input.left&&!input.right&&typeof input.steeringTarget==='number'&&Number.isFinite(input.steeringTarget)) next.steering=approach(v.steering,Math.max(-spec.maxSteering,Math.min(spec.maxSteering,input.steeringTarget)),steeringRate*dt);
  const speedLimit = input.creep ? Math.min(spec.maxSpeed, CREEP_SPEED_KMH / 3.6) : spec.maxSpeed;
  const target = input.drive && !input.brake ? (v.gear === 'D' ? 1 : -1) * speedLimit : 0;
  next.speed=approach(v.speed,target,(input.brake?3:input.drive?0.6:COAST_DECELERATION)*dt);
  const speed=(v.speed+next.speed)/2;
  const omega=speed/spec.wheelbase*Math.tan((v.steering+next.steering)/2);
  next.x+=speed*Math.cos(v.heading+omega*dt/2)*dt;
  next.y+=speed*Math.sin(v.heading+omega*dt/2)*dt;
  next.heading=normalizeAngle(v.heading+omega*dt);
  return next;
}
export type ScoreItem={label:string;points:number;maximum:number};
export type ParkingAssessment={
  reason:'confirmed'|'collision';score:number;qualified:boolean;inside:boolean;
  coverage:number;angleDegrees:number;lateralOffset:number;longitudinalOffset:number;
  items:ScoreItem[];
};
// Clip the vehicle footprint to the target in target-local coordinates.
export function assessParking(body:Rect,target:Rect,crossings:number,reason:ParkingAssessment['reason']='confirmed'):ParkingAssessment {
  const c=Math.cos(target.heading),s=Math.sin(target.heading);
  let polygon=corners(body).map(p=>({x:(p.x-target.x)*c+(p.y-target.y)*s,y:-(p.x-target.x)*s+(p.y-target.y)*c}));
  for(const [axis,limit,sign] of [['x',target.length/2,1],['x',target.length/2,-1],['y',target.width/2,1],['y',target.width/2,-1]] as const){
    const next:Point[]=[];
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],da=sign*a[axis]-limit,db=sign*b[axis]-limit;
      if(da<=0)next.push(a);
      if((da<=0)!==(db<=0)){const t=da/(da-db);next.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});}
    }
    polygon=next;
  }
  const area=Math.abs(polygon.reduce((sum,p,i)=>{const q=polygon[(i+1)%polygon.length];return sum+p.x*q.y-p.y*q.x;},0))/2;
  const coverage=Math.min(1,area/(body.length*body.width));
  const angleDegrees=Math.abs(normalizeAngle(body.heading-target.heading))*180/Math.PI;
  const longitudinalOffset=(body.x-target.x)*c+(body.y-target.y)*s,lateralOffset=-(body.x-target.x)*s+(body.y-target.y)*c;
  const clamp=(value:number)=>Math.max(0,Math.min(1,value));
  const balance=clamp(1-.65*Math.abs(lateralOffset)/Math.max((target.width-body.width)/2,.25)-.35*Math.abs(longitudinalOffset)/Math.max((target.length-body.length)/2,.25));
  const items:ScoreItem[]=[
    {label:'完整入位',points:Math.round(40*coverage),maximum:40},
    {label:'车身方向',points:Math.round(25*clamp(1-angleDegrees/30)),maximum:25},
    {label:'停放位置',points:Math.round(25*balance),maximum:25},
    {label:'操作规范',points:Math.max(0,10-crossings*2),maximum:10},
  ];
  const inside=isInside(body,target),qualified=inside&&angleDegrees<=5;
  // A collision invalidates the attempt. An incomplete/wrong-facing park cannot pass.
  const score=reason==='collision'?0:Math.min(qualified?100:59,items.reduce((sum,item)=>sum+item.points,0));
  return {reason,score,qualified:qualified&&reason!=='collision',inside,coverage,angleDegrees,lateralOffset,longitudinalOffset,items};
}
export type Phase='ready'|'running'|'paused'|'completed'|'failed';
export class Simulation {
  readonly replay=new ParkingReplay();
  vehicle: Vehicle;
  phase: Phase='ready';
  elapsed=0; collisions=0; crossings=0;
  travelSegment?: { gear: Vehicle['gear']; distance: number };
  result?:ParkingAssessment;
  collision?:CollisionContact;
  blocked=false; collisionVisible=false; lines=new Set<string>();
  private priorPhase: 'ready'|'running'='ready';
  constructor(public scenario: Scenario,public readonly modelId:VehicleModelId=DEFAULT_VEHICLE) {
    this.vehicle={...scenario.spawn,modelId,gear:'R',speed:0,steering:0};
    this.captureReplay(true);
  }
  reset() {
    this.vehicle={...this.scenario.spawn,modelId:this.modelId,gear:'R',speed:0,steering:0};
    this.phase='ready'; this.elapsed=0; this.collisions=0; this.crossings=0; this.result=undefined;this.collision=undefined;
    this.travelSegment=undefined;
    this.lines.clear();this.blocked=false;this.collisionVisible=false;
    this.replay.reset();this.captureReplay(true);
  }
  pause() {
    if(this.phase!=='ready' && this.phase!=='running') return;
    this.priorPhase=this.phase;this.phase='paused';this.vehicle.speed=0;
    this.captureReplay(true);
  }
  resume() { if(this.phase==='paused') this.phase=this.priorPhase; }
  setGear(gear: 'D'|'R') {
    if(this.phase!=='ready'&&this.phase!=='running') return false;
    if(Math.abs(this.vehicle.speed)>0.02) return false;
    const changed=this.vehicle.gear!==gear;
    this.vehicle.gear=gear;this.vehicle.speed=0;this.blocked=true;
    if(changed) this.captureReplay(true);
    return true;
  }
  get angleError() { return Math.abs(normalizeAngle(this.vehicle.heading-this.scenario.target.heading)); }
  get inside() { return isInside(carRect(this.vehicle),this.scenario.target); }
  get clearances(){return parkingClearances(carRect(this.vehicle),this.scenario.target,this.scenario.obstacles);}
  get canConfirm(){return (this.phase==='ready'||this.phase==='running')&&Math.abs(this.vehicle.speed)<=.02;}
  confirmParking(){
    if(!this.canConfirm)return false;
    this.vehicle.speed=0;this.phase='completed';
    this.result=assessParking(carRect(this.vehicle),this.scenario.target,this.crossings);
    this.captureReplay(true);
    return true;
  }
  private captureReplay(force=false, crossed?:readonly string[]) {
    this.replay.capture({time:this.elapsed, vehicle:this.vehicle, lines:this.lines, collision:this.collision, force, crossed});
  }
  get nearest() {
    const body=carRect(this.vehicle);
    return this.scenario.obstacles.reduce((result,o)=>{const distance=rectDistance(body,o);return distance<result.distance?{distance,id:o.id}:result;},{distance:Infinity,id:''});
  }
  get feedback(): { kind: 'neutral'|'warning'|'danger'|'success'; title: string; detail: string } {
    if(this.phase==='failed') return {kind:'danger',title:'发生碰撞，本次练习结束',detail:'重新练习前，留意车头和车尾的外摆空间'};
    if(this.phase==='completed') return {kind:this.result?.qualified?'success':'warning',title:'停车评估已完成',detail:'查看本次得分，找到下一次可以改进的地方'};
    if(this.lines.size) return {kind:'danger',title:'车身越线，请调整位置',detail:'入口可以通行，侧边与后边需要留出余量'};
    if(this.inside) {
      if(this.angleError>5*Math.PI/180) return {kind:'warning',title:'已经入位，再把车身摆正',detail:'让车身与车位边线平行，车头朝向指定方向'};
      if(Math.abs(this.vehicle.speed)>0.02) return {kind:'warning',title:'位置不错，现在刹车停稳',detail:'停稳后点击“停车完毕”提交评分'};
      return {kind:'success',title:'已经入位，可继续调整或提交',detail:'点击“停车完毕”后才会结束并评分'};
    }
    if(this.nearest.distance<=0.5) return {kind:'warning',title:'注意距离，慢一点调整',detail:'车身已接近障碍，留意车头和车尾的摆动'};
    const side = parkingSideLabel[this.scenario.side];
    const title = this.scenario.project==='parallel' ? `倒入${side}车位，把车身摆正` : `从${side}倒入，车头朝向库口`;
    return {kind:'neutral',title,detail:'用下方方向盘转向，按住行驶踏板移动'};
  }
  step(input: Input, dt=STEP) {
    if(this.phase!=='ready'&&this.phase!=='running') return;
    if(!input.drive) { this.blocked=false;this.collisionVisible=false; }
    const before={...this.vehicle};
    const next=integrate(before,{...input,drive:input.drive&&!this.blocked},dt);
    const hit=this.scenario.obstacles.filter(o=>intersects(carRect(next),o));
    if(hit.length) {
      let low=0,high=1;
      for(let i=0;i<12;i++) {
        const t=(low+high)/2;
        const candidate={...next,x:before.x+(next.x-before.x)*t,y:before.y+(next.y-before.y)*t,heading:before.heading+normalizeAngle(next.heading-before.heading)*t};
        if(this.scenario.obstacles.some(o=>intersects(carRect(candidate),o))) high=t;else low=t;
      }
      const t=Math.max(0,low-0.001);
      next.x=before.x+(next.x-before.x)*t;next.y=before.y+(next.y-before.y)*t;
      next.heading=before.heading+normalizeAngle(next.heading-before.heading)*t;next.speed=0;
      this.collisions++;this.blocked=true;this.collisionVisible=true;
      const body=carRect(next);
      const obstacle=this.scenario.obstacles.reduce((nearest,o)=>rectDistance(body,o)<rectDistance(body,nearest)?o:nearest,hit[0]);
      this.collision=collisionContact(body,obstacle);
    }
    const traveled = Math.hypot(next.x - before.x, next.y - before.y);
    if (traveled > 0) {
      if (!this.travelSegment || before.speed === 0) this.travelSegment = { gear: before.gear, distance: 0 };
      this.travelSegment.distance += traveled;
    }
    this.vehicle=next;
    const body=carRect(next);
    const currentLines=new Set<string>();
    const crossedLines:string[]=[];
    for(const b of this.scenario.boundaries) {
      if(b.entry) continue;
      let touched=false;
      for(let i=0;i<=3;i++) {
        const t=i/3;
        if(intersects(carRect({...next,x:before.x+(next.x-before.x)*t,y:before.y+(next.y-before.y)*t,heading:before.heading+normalizeAngle(next.heading-before.heading)*t}),b)) touched=true;
      }
      if(touched&&!this.lines.has(b.id)) crossedLines.push(b.id);
      if(intersects(body,b)) currentLines.add(b.id);
    }
    if(crossedLines.length) this.crossings++;
    if(this.phase==='ready'&&traveled>1e-7) {
      this.replay.capture({time:0, vehicle:before, lines:this.lines, force:true});
      this.phase='running';
    }
    this.lines=currentLines;
    if(this.phase==='running') this.elapsed+=dt;
    if(hit.length){this.phase='failed';this.vehicle.speed=0;this.result=assessParking(body,this.scenario.target,this.crossings,'collision');}
    if(this.phase!=='ready') this.captureReplay(false,crossedLines);
  }
}

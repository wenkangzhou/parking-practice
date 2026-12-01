import { DEFAULT_VEHICLE, VEHICLE_MODELS, getVehicleSpec, type VehicleModelId } from './vehicles';
export const CAR = VEHICLE_MODELS.sedan;
export const STEP = 1 / 60;
export type Point = { x: number; y: number };
export type Rect = Point & { length: number; width: number; heading: number; id?: string };
export type Vehicle = Point & { heading: number; speed: number; steering: number; gear: 'D' | 'R'; modelId: VehicleModelId };
export type Input = { drive: boolean; brake: boolean; left: boolean; right: boolean; center: boolean; steeringTarget?: number };
export const emptyInput = (): Input => ({ drive: false, brake: false, left: false, right: false, center: false });
export type Boundary = Rect & { id: string; entry?: boolean };
export type Obstacle = Rect & { id: string; kind: 'car' | 'curb' | 'wall'; color?: string; height?: number };
export type Scenario = {
  id: 'parallel-right' | 'reverse-bay-right'; title: string; short: string; english: string; description: string;
  spawn: Point & { heading: number }; target: Rect; obstacles: Obstacle[]; boundaries: Boundary[];
  view: { minX: number; maxX: number; minY: number; maxY: number }; tips: { title: string; text: string }[];
};

export function normalizeAngle(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)); }
export function approach(value: number, target: number, amount: number) { return value < target ? Math.min(value + amount, target) : Math.max(value - amount, target); }
export function carRect(v: Vehicle): Rect { const spec=getVehicleSpec(v.modelId);return { x: v.x + spec.centerOffset * Math.cos(v.heading), y: v.y + spec.centerOffset * Math.sin(v.heading), length: spec.length, width: spec.width, heading: v.heading }; }
export function corners(r: Rect): Point[] {
  const c = Math.cos(r.heading), s = Math.sin(r.heading);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) => ({ x: r.x + a * r.length / 2 * c - b * r.width / 2 * s, y: r.y + a * r.length / 2 * s + b * r.width / 2 * c }));
}
export function intersects(a: Rect, b: Rect, padding = 0): boolean {
  const ac = corners(a), bc = corners(b);
  for (const angle of [a.heading, a.heading + Math.PI/2, b.heading, b.heading + Math.PI/2]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const ap = ac.map(p => p.x*c+p.y*s), bp = bc.map(p => p.x*c+p.y*s);
    if (Math.max(...ap) + padding < Math.min(...bp) || Math.max(...bp) + padding < Math.min(...ap)) return false;
  }
  return true;
}
function segmentDistance(p: Point, a: Point, b: Point) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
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
  const target=input.drive && !input.brake ? (v.gear==='D'?1:-1)*spec.maxSpeed : 0;
  next.speed=approach(v.speed,target,(input.brake?3:input.drive?0.6:2)*dt);
  const speed=(v.speed+next.speed)/2;
  const omega=speed/spec.wheelbase*Math.tan((v.steering+next.steering)/2);
  next.x+=speed*Math.cos(v.heading+omega*dt/2)*dt;
  next.y+=speed*Math.sin(v.heading+omega*dt/2)*dt;
  next.heading=normalizeAngle(v.heading+omega*dt);
  return next;
}
export type Phase='ready'|'running'|'paused'|'completed';
export class Simulation {
  vehicle: Vehicle;
  phase: Phase='ready';
  elapsed=0; collisions=0; crossings=0; hold=0;
  blocked=false; collisionVisible=false; lines=new Set<string>();
  private contacts=new Set<string>();
  private priorPhase: 'ready'|'running'='ready';
  constructor(public scenario: Scenario,public readonly modelId:VehicleModelId=DEFAULT_VEHICLE) { this.vehicle={...scenario.spawn,modelId,gear:'R',speed:0,steering:0}; }
  reset() {
    this.vehicle={...this.scenario.spawn,modelId:this.modelId,gear:'R',speed:0,steering:0};
    this.phase='ready'; this.elapsed=0; this.collisions=0; this.crossings=0; this.hold=0;
    this.contacts.clear();this.lines.clear();this.blocked=false;this.collisionVisible=false;
  }
  pause() {
    if(this.phase!=='ready' && this.phase!=='running') return;
    this.priorPhase=this.phase;this.phase='paused';this.vehicle.speed=0;this.hold=0;
  }
  resume() { if(this.phase==='paused') this.phase=this.priorPhase; }
  setGear(gear: 'D'|'R') {
    if(this.phase==='completed'||this.phase==='paused') return false;
    if(Math.abs(this.vehicle.speed)>0.02) return false;
    this.vehicle.gear=gear;this.vehicle.speed=0;this.blocked=true; return true;
  }
  get angleError() { return Math.abs(normalizeAngle(this.vehicle.heading-this.scenario.target.heading)); }
  get inside() { return isInside(carRect(this.vehicle),this.scenario.target); }
  get nearest() {
    const body=carRect(this.vehicle);
    return this.scenario.obstacles.reduce((result,o)=>{const distance=rectDistance(body,o);return distance<result.distance?{distance,id:o.id}:result;},{distance:Infinity,id:''});
  }
  get feedback(): { kind: 'neutral'|'warning'|'danger'|'success'; title: string; detail: string } {
    if(this.phase==='completed') return {kind:'success',title:'停得漂亮，练习完成',detail:'每一把练习，都在积累你的车感'};
    if(this.collisionVisible) return {kind:'danger',title:'碰到障碍了，先停一下',detail:'松开行驶踏板，调整方向或换挡后再试'};
    if(this.lines.size) return {kind:'danger',title:'车身越线，请调整位置',detail:'入口可以通行，侧边与后边需要留出余量'};
    if(this.inside) {
      if(this.angleError>5*Math.PI/180) return {kind:'warning',title:'已经入位，再把车身摆正',detail:'让车身与车位边线平行，车头朝向指定方向'};
      if(Math.abs(this.vehicle.speed)>0.02) return {kind:'warning',title:'位置不错，现在刹车停稳',detail:'停稳并保持 1 秒，就能完成练习'};
      return {kind:'success',title:'保持停稳，即将完成',detail:'车辆已入位，方向也已摆正'};
    }
    if(this.nearest.distance<=0.5) return {kind:'warning',title:'注意距离，慢一点调整',detail:'车身已接近障碍，留意车头和车尾的摆动'};
    return {kind:'neutral',title:this.scenario.id==='parallel-right'?'倒入右侧车位，把车身摆正':'车尾先进库，车头朝向库口',detail:'用下方方向盘转向，按住行驶踏板移动'};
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
      if(hit.some(o=>!this.contacts.has(o.id))) this.collisions++;
      hit.forEach(o=>this.contacts.add(o.id));this.blocked=true;this.collisionVisible=true;
    }
    this.vehicle=next;
    const body=carRect(next);
    this.scenario.obstacles.forEach(o=>{if(rectDistance(body,o)>0.025) this.contacts.delete(o.id);});
    const currentLines=new Set<string>();
    let newLine=false;
    for(const b of this.scenario.boundaries) {
      if(b.entry) continue;
      let touched=false;
      for(let i=0;i<=3;i++) {
        const t=i/3;
        if(intersects(carRect({...next,x:before.x+(next.x-before.x)*t,y:before.y+(next.y-before.y)*t,heading:before.heading+normalizeAngle(next.heading-before.heading)*t}),b)) touched=true;
      }
      if(touched&&!this.lines.has(b.id)) newLine=true;
      if(intersects(body,b)) currentLines.add(b.id);
    }
    if(newLine) this.crossings++;
    this.lines=currentLines;
    if(this.phase==='ready'&&Math.hypot(next.x-before.x,next.y-before.y)>1e-7) this.phase='running';
    if(this.phase==='running') this.elapsed+=dt;
    const good=this.inside&&this.angleError<=5*Math.PI/180&&Math.abs(next.speed)<=0.02&&!hit.length&&!this.lines.size;
    this.hold=good?this.hold+dt:0;
    if(this.hold>=1-1e-8) { this.phase='completed';this.vehicle.speed=0; }
  }
}

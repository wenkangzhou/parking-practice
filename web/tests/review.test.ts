import {describe,it,expect} from 'vitest';
import {collisionContact,directionalClearance,parkingClearances,Simulation,carRect,emptyInput,rectDistance,type Obstacle} from '../src/simulation';
import {scenarioForVehicle} from '../src/scenarios';
import {ROAD_WIDTHS,type RoadWidthId} from '../src/road-widths';

const body={x:0,y:0,length:4,width:2,heading:0};
const wall=(id:string,x:number,y:number,length:number,width:number,heading=0):Obstacle=>({id,x,y,length,width,heading,kind:'wall'});
describe('碰撞接触点与现场净空',()=>{
  it('车头碰平直边界时标记实际接触面的中点',()=>{
    const contact=collisionContact(body,wall('front',2.101,0,.2,10));
    expect(contact.part).toBe('车头');expect(contact.vehiclePoint).toEqual({x:2,y:0});
    expect(contact.obstaclePoint.x).toBeCloseTo(2.001);expect(contact.point.x).toBeCloseTo(2.0005);
  });
  it('旋转车身的角点接触仍落在真实最近边界，左右与前后分类跟随车头',()=>{
    const heading=.6,c=Math.cos(heading),s=Math.sin(heading),corner={x:2*c-s,y:2*s+c};
    const obstacle=wall('corner',corner.x+.201,corner.y+.201,.4,.4);
    const contact=collisionContact({...body,heading},obstacle);
    expect(Math.hypot(contact.vehiclePoint.x-contact.obstaclePoint.x,contact.vehiclePoint.y-contact.obstaclePoint.y)).toBeCloseTo(rectDistance({...body,heading},obstacle));
    expect(contact.vehiclePoint.x).toBeCloseTo(corner.x);expect(contact.vehiclePoint.y).toBeCloseTo(corner.y);expect(contact.part).toBe('左前角');
  });
  it('净空按整个车身平移计算，忽略不在行驶走廊的障碍',()=>{
    const obstacles=[wall('front',7,0,2,2),wall('rear',-6,0,2,2),wall('side',2.2,5,1,1)];
    expect(directionalClearance(body,obstacles,{x:1,y:0})).toBeCloseTo(4);
    expect(directionalClearance(body,obstacles,{x:-1,y:0})).toBeCloseTo(3);
    expect(directionalClearance(body,[obstacles[2]],{x:1,y:0})).toBe(Infinity);
    expect(directionalClearance(body,[wall('angled',6,0,2,2,Math.PI/4)],{x:1,y:0})).toBeCloseTo(4-Math.SQRT2);
  });
  it('车位线余量有正负，倒库旋转后与侧方一致',()=>{
    const target={...body,length:6,width:3};
    expect(parkingClearances(body,target,[])).toMatchObject({left:.5,right:.5});
    expect(parkingClearances({...body,y:.8},target,[]).left).toBeCloseTo(-.3);
    expect(parkingClearances({...body,heading:Math.PI/2},{...target,heading:Math.PI/2},[]).left).toBeCloseTo(.5);
  });
  it('碰撞快照贴近实际接触点、终局不再改变，重练清除',()=>{
    const sim=new Simulation(scenarioForVehicle('parallel-right','suv'));
    sim.vehicle.gear='D';for(let i=0;i<650;i++)sim.step({...emptyInput(),drive:true});
    expect(sim.phase).toBe('failed');expect(sim.collision?.obstacleId).toBe('right');expect(sim.collision?.part).toBe('车头');
    expect(rectDistance(carRect(sim.vehicle),sim.scenario.obstacles.find(o=>o.id===sim.collision!.obstacleId)!)).toBeLessThan(.001);
    const before=JSON.stringify([sim.vehicle,sim.collision,sim.result,sim.elapsed]);
    for(let i=0;i<80;i++)sim.step({...emptyInput(),drive:true,left:true});
    expect(JSON.stringify([sim.vehicle,sim.collision,sim.result,sim.elapsed])).toBe(before);
    sim.reset();expect(sim.collision).toBeUndefined();
  });
});
describe('三档真实道路净宽',()=>{
  for(const id of ['parallel-right','reverse-bay-right'] as const)it(`${id} 邻车或路沿内沿决定净宽，车位与评分区域不变`,()=>{
    const widths=[];
    for(const preset of Object.keys(ROAD_WIDTHS) as RoadWidthId[])for(const nearby of [true,false]){
      const scene=scenarioForVehicle(id,'suv',nearby,preset),road=scene.road!;
      const edge=nearby?scene.obstacles.find(o=>o.id==='opposite-car-0')!.y-.9:scene.obstacles.find(o=>o.id==='top')!.y-.2;
      expect(edge-road.entryY).toBeCloseTo(road.width);
      expect(scene.target).toEqual(scenarioForVehicle(id,'suv').target);
      expect(scene.obstacles.every(o=>rectDistance(carRect(new Simulation(scene).vehicle),o)>0)).toBe(true);
      if(nearby)widths.push(road.width);
    }
    expect(widths[0]).toBeGreaterThan(widths[1]);expect(widths[1]).toBeGreaterThan(widths[2]);
  });
});

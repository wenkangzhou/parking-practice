import { describe,it,expect } from 'vitest';
import { Simulation,carRect,integrate,emptyInput,STEP } from '../src/simulation';
import { scenarioForVehicle } from '../src/scenarios';
import { DEFAULT_VEHICLE,getVehicleSpec, type VehicleModelId } from '../src/vehicles';
import { ROAD_WIDTHS, type RoadWidthId } from '../src/road-widths';
import { predictGuides,predictVehicle } from '../src/guides';
import { routesForVehicle,runActions } from './reference-routes';

describe('车型共享运动、碰撞与辅助线参数',()=>{
  it('默认 SUV，重练保留车型与车身尺寸',()=>{
    expect(DEFAULT_VEHICLE).toBe('suv');
    const sim=new Simulation(scenarioForVehicle('parallel-right','suv'));
    sim.vehicle.x=8;sim.reset();
    expect(sim.vehicle.modelId).toBe('suv');
    expect(carRect(sim.vehicle)).toMatchObject({length:4.9,width:1.95,x:sim.vehicle.x+1.45});
    const sedan=new Simulation(scenarioForVehicle('parallel-right','sedan'),'sedan');
    sedan.reset();expect(carRect(sedan.vehicle)).toMatchObject({length:4.5,width:1.8});
  });
  for(const modelId of ['suv','sedan'] as VehicleModelId[]){
    for(const roadWidth of Object.keys(ROAD_WIDTHS) as RoadWidthId[])for(const nearbyCars of [true,false])it.each(['parallel-right','reverse-bay-right','parallel-left','reverse-bay-left'] as const)(`${roadWidth} ${modelId} ${nearbyCars?'有车':'无车'} 的 %s 可无碰撞、无越线完成`,id=>{
      const scenario=scenarioForVehicle(id,modelId,nearbyCars,roadWidth);
      const route=routesForVehicle(modelId,Math.abs(scenario.spawn.y),scenario.side)[scenario.project];
      const sim=runActions(new Simulation(scenario,modelId),route);
      expect(sim.collisions,JSON.stringify(sim.vehicle)).toBe(0);
      expect(sim.crossings,JSON.stringify(sim.vehicle)).toBe(0);
      expect(sim.inside,JSON.stringify(sim.vehicle)).toBe(true);
      expect(sim.phase,JSON.stringify(sim.vehicle)).toBe('running');
      expect(sim.confirmParking()).toBe(true);expect(sim.result?.qualified).toBe(true);
    });
    it(`${modelId} 的 5 米预测与实际行驶、车宽一致`,()=>{
      const spec=getVehicleSpec(modelId);
      for(const gear of ['D','R'] as const){
        const start={x:0,y:0,heading:.3,modelId,gear,speed:spec.maxSpeed*(gear==='R'?-1:1),steering:spec.maxSteering};
        let actual={...start};const ticks=540;
        for(let i=0;i<ticks;i++)actual=integrate(actual,{...emptyInput(),drive:true},STEP);
        const expected=predictVehicle(start,spec.maxSpeed*ticks*STEP);
        expect(actual.x).toBeCloseTo(expected.x,4);expect(actual.y).toBeCloseTo(expected.y,4);
        const guide=predictGuides(start);
        expect(guide.samples.at(-1)!.distance).toBe(5);
        expect(guide.samples.length).toBe(101);
        for(const p of guide.samples)expect(Math.hypot(p.left.x-p.right.x,p.left.y-p.right.y)).toBeCloseTo(spec.width);
      }
    });
  }
});

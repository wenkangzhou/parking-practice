import { describe,expect,it } from 'vitest';
import { CAR, STEP, Simulation, carRect, emptyInput, integrate, intersects, isInside, normalizeAngle, rectDistance, type Vehicle } from '../src/simulation';
import { scenarios } from '../src/scenarios';
import { referenceRoutes,runActions } from './reference-routes';

const initial=(gear:'D'|'R'='R'):Vehicle=>({x:0,y:0,heading:0,speed:0,steering:0,gear,modelId:'sedan'});
describe('车辆运动与几何边界',()=>{
  it.each(['D', 'R'] as const)('%s 挡切换慢挪限速，松手后停稳',gear=>{
    const drive={...emptyInput(),drive:true};
    const creep={...drive,creep:true};
    const normal=integrate(initial(gear),drive,1);
    const slowing=integrate(normal,creep,STEP);
    const slow=integrate(slowing,creep,1);
    expect(Math.abs(normal.speed)*3.6).toBeCloseTo(2);
    expect(Math.abs(slowing.speed)).toBeLessThan(Math.abs(normal.speed));
    expect(slow.speed*3.6).toBeCloseTo(gear==='D'?0.8:-0.8);
    expect(Math.abs(integrate(slow,drive,1).speed)*3.6).toBeCloseTo(2);
    expect(integrate(slow,{...emptyInput(),creep:true},.15).speed).toBe(0);
    expect(integrate(slow,{...creep,brake:true},.1).speed).toBe(0);
  });
  it('前进向左与倒车向左的车头旋转方向相反',()=>{
    const forward=integrate({...initial('D'),speed:.5,steering:.3},emptyInput(),1/60);
    const reverse=integrate({...initial('R'),speed:-.5,steering:.3},emptyInput(),1/60);
    expect(forward.heading).toBeGreaterThan(0);expect(reverse.heading).toBeLessThan(0);
    expect(reverse.x).toBeLessThan(0);
  });
  it('静止转向不会让车身原地转动，转向松开后保持',()=>{
    const turned=integrate(initial(),{...emptyInput(),right:true},.3);
    expect(turned.x).toBe(0);expect(turned.heading).toBe(0);expect(turned.steering).toBeLessThan(0);
    expect(integrate(turned,emptyInput(),.1).steering).toBe(turned.steering);
  });
  it('刹车不会产生反向运动，回正不越过零',()=>{
    const stopped=integrate({...initial('D'),speed:.01,steering:.01},{...emptyInput(),brake:true,center:true},1/60);
    expect(stopped.speed).toBe(0);expect(stopped.steering).toBe(0);
  });
  it('拖动方向盘的目标转角平滑响应，限制范围并允许回正优先',()=>{
    const turned=integrate(initial(),{...emptyInput(),steeringTarget:99},1);
    expect(turned.steering).toBe(CAR.maxSteering);expect(turned.heading).toBe(0);
    const centered=integrate(turned,{...emptyInput(),steeringTarget:CAR.maxSteering,center:true},1);
    expect(centered.steering).toBe(0);
    const unchanged=integrate(turned,{...emptyInput(),steeringTarget:NaN},1);
    expect(unchanged.steering).toBe(turned.steering);
  });
  it('完整车身入位与车角在外区别判定',()=>{
    const target={x:0,y:0,length:5.8,width:2.8,heading:0};
    expect(isInside({x:0,y:0,length:4.5,width:1.8,heading:0},target)).toBe(true);
    expect(isInside({x:.8,y:0,length:4.5,width:1.8,heading:0},target)).toBe(false);
    expect(isInside({x:0,y:0,length:4.5,width:1.8,heading:.5},target)).toBe(false);
  });
  it('矩形最短距离涵盖旋转、重叠与相切',()=>{
    const a={x:0,y:0,length:2,width:2,heading:0};
    expect(rectDistance(a,{...a,x:3})).toBeCloseTo(1);
    expect(intersects(a,{...a,x:2})).toBe(true);
    expect(rectDistance(a,{...a,heading:Math.PI/4})).toBe(0);
    expect(normalizeAngle(Math.PI)).toBeCloseTo(Math.PI);
  });
});
describe('练习状态与判定',()=>{
  it('本段距离包含松开后的滑行，停稳保留，下一段按实际挡位重新计数',()=>{
    const sim=new Simulation(scenarios['parallel-right'], 'sedan');
    const startX=sim.vehicle.x;
    const creep={...emptyInput(),creep:true};
    for(let i=0;i<60;i++)sim.step({...creep,drive:true});
    const beforeRelease=sim.travelSegment!.distance;
    for(let i=0;i<30;i++)sim.step(creep);
    expect(sim.vehicle.speed).toBe(0);
    expect(sim.travelSegment?.gear).toBe('R');
    expect(sim.travelSegment!.distance).toBeGreaterThan(beforeRelease);
    expect(sim.travelSegment!.distance).toBeCloseTo(startX-sim.vehicle.x);
    const lastDistance=sim.travelSegment!.distance;
    expect(sim.setGear('D')).toBe(true);
    sim.step({...creep,drive:true});
    expect(sim.travelSegment?.distance).toBe(lastDistance);
    sim.step(creep);
    for(let i=0;i<20;i++)sim.step({...creep,drive:true});
    expect(sim.travelSegment?.gear).toBe('D');
    expect(sim.travelSegment!.distance).toBeLessThan(lastDistance);
    sim.pause();sim.resume();sim.reset();
    expect(sim.travelSegment).toBeUndefined();
  });
  it.each(Object.values(scenarios))('$title 有可走通的无碰撞无越线路线',scenario=>{
    const sim=runActions(new Simulation(scenario, 'sedan'),referenceRoutes[scenario.id]);
    expect(sim.collisions,JSON.stringify(sim.vehicle)).toBe(0);
    expect(sim.crossings,JSON.stringify(sim.vehicle)).toBe(0);
    expect(sim.inside,JSON.stringify(sim.vehicle)).toBe(true);
    expect(sim.phase).toBe('running');expect(sim.confirmParking()).toBe(true);expect(sim.result?.qualified).toBe(true);
  });
  it('倒库入口开放，反向朝向不算完成',()=>{
    const sim=new Simulation(scenarios['reverse-bay-right'], 'sedan');
    sim.vehicle={...initial(),x:0,y:0,heading:Math.PI/2};
    sim.step(emptyInput());expect(sim.crossings).toBe(0);
    sim.vehicle={...initial(),x:0,y:-1.55,heading:-Math.PI/2};
    for(let i=0;i<65;i++)sim.step(emptyInput());
    expect(sim.inside).toBe(true);expect(sim.phase).not.toBe('completed');
    expect(sim.confirmParking()).toBe(true);expect(sim.result?.qualified).toBe(false);expect(sim.result!.score).toBeLessThan(60);
  });
  it('入位停稳不会自动结束，可继续驾驶，只有确认后才冻结结果',()=>{
    const sim=new Simulation(scenarios['parallel-right'],'sedan');sim.vehicle={...initial(),x:-CAR.centerOffset,y:0};
    sim.step({...emptyInput(),drive:true});sim.step({...emptyInput(),brake:true});
    for(let i=0;i<600;i++)sim.step(emptyInput());
    expect(sim.phase).toBe('running');expect(sim.result).toBeUndefined();
    expect(sim.setGear('D')).toBe(true);sim.step(emptyInput());sim.step({...emptyInput(),drive:true});expect(sim.vehicle.speed).toBeGreaterThan(0);
    sim.step({...emptyInput(),brake:true});expect(sim.confirmParking()).toBe(true);
    expect(sim.phase).toBe('completed');expect(sim.result?.qualified).toBe(true);
    const before=JSON.stringify([sim.vehicle,sim.result,sim.elapsed]);
    for(let i=0;i<60;i++)sim.step({...emptyInput(),drive:true,left:true});
    sim.resume();expect(sim.setGear('R')).toBe(false);expect(sim.confirmParking()).toBe(false);
    expect(JSON.stringify([sim.vehicle,sim.result,sim.elapsed])).toBe(before);
  });
  it('行驶和暂停时不能提交，低分停车也必须由用户确认',()=>{
    const sim=new Simulation(scenarios['parallel-right'],'sedan');sim.vehicle.speed=.1;expect(sim.confirmParking()).toBe(false);
    sim.pause();expect(sim.confirmParking()).toBe(false);sim.resume();
    expect(sim.confirmParking()).toBe(true);expect(sim.result?.qualified).toBe(false);expect(sim.result!.score).toBeLessThan(60);
  });
  it('暂停时停止运动和计时，重练清空统计与状态',()=>{
    const sim=new Simulation(scenarios['parallel-right'], 'sedan');sim.step({...emptyInput(),drive:true});sim.pause();
    const before=JSON.stringify(sim.vehicle),time=sim.elapsed;
    for(let i=0;i<30;i++)sim.step({...emptyInput(),drive:true});
    expect(JSON.stringify(sim.vehicle)).toBe(before);expect(sim.elapsed).toBe(time);
    sim.collisions=3;sim.resume();sim.reset();expect(sim.collisions).toBe(0);expect(sim.phase).toBe('ready');expect(sim.vehicle.gear).toBe('R');
  });
  it('换挡必须停稳，并等待松开行驶键',()=>{
    const sim=new Simulation(scenarios['parallel-right'], 'sedan');sim.vehicle.speed=.2;expect(sim.setGear('D')).toBe(false);
    sim.vehicle.speed=0;expect(sim.setGear('D')).toBe(true);sim.step({...emptyInput(),drive:true});expect(sim.vehicle.speed).toBe(0);
    sim.step(emptyInput());sim.step({...emptyInput(),drive:true});expect(sim.vehicle.speed).toBeGreaterThan(0);
  });
  it('碰撞立即结束且不穿透，继续操作、换挡和暂停都不能恢复',()=>{
    const sim=new Simulation(scenarios['parallel-right'],'sedan');sim.vehicle={...initial('D'),x:7,y:4};
    for(let i=0;i<700;i++)sim.step({...emptyInput(),drive:true});
    expect(sim.phase).toBe('failed');expect(sim.collisions).toBe(1);expect(sim.result).toMatchObject({reason:'collision',score:0,qualified:false});
    const body=carRect(sim.vehicle);expect(sim.scenario.obstacles.some(o=>intersects(body,o))).toBe(false);
    const before=JSON.stringify([sim.vehicle,sim.result,sim.elapsed]);
    sim.step(emptyInput());sim.pause();sim.resume();expect(sim.setGear('R')).toBe(false);expect(sim.confirmParking()).toBe(false);
    for(let i=0;i<100;i++)sim.step({...emptyInput(),drive:true,left:true});
    expect(JSON.stringify([sim.vehicle,sim.result,sim.elapsed])).toBe(before);
    sim.reset();expect(sim.phase).toBe('ready');expect(sim.result).toBeUndefined();expect(sim.collisions).toBe(0);
  });
  it('禁止线接触去重，有限边界的延长线不触发',()=>{
    const sim=new Simulation(scenarios['reverse-bay-right'], 'sedan');sim.vehicle={...initial(),x:1.5,y:-2,heading:Math.PI/2};
    for(let i=0;i<5;i++)sim.step(emptyInput());expect(sim.crossings).toBe(1);
    sim.vehicle.x=0;sim.step(emptyInput());sim.vehicle.x=1.5;sim.step(emptyInput());expect(sim.crossings).toBe(2);
    sim.reset();sim.vehicle={...initial(),x:1.5,y:4,heading:Math.PI/2};sim.step(emptyInput());expect(sim.crossings).toBe(0);
  });
});

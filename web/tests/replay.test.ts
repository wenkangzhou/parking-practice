import { expect, it } from 'vitest';
import { ParkingReplay } from '../src/replay';
import { scenarioForVehicle, scenarios } from '../src/scenarios';
import { emptyInput, Simulation } from '../src/simulation';
import type { RouteStep } from '../src/parking-route';
import { referenceRoutes, runActions } from './reference-routes';

it.each(Object.values(scenarios))('$title 回放从出发位置到手动确认的停车位置', scenario => {
  const sim=runActions(new Simulation(scenario,'sedan'),referenceRoutes[scenario.id]);
  expect(sim.confirmParking()).toBe(true);
  expect(sim.result?.qualified).toBe(true);
  expect(sim.replay.at(0)?.vehicle).toMatchObject(scenario.spawn);
  expect(sim.replay.at(sim.replay.duration)?.vehicle).toEqual(sim.vehicle);
  expect(sim.replay.duration).toBe(sim.elapsed);
  expect(sim.replay.marks).toEqual([]);
  const parked={...sim.vehicle};
  expect(sim.replay.at(sim.replay.duration/2)?.vehicle).not.toEqual(parked);
  expect(sim.vehicle).toEqual(parked);
});

it('越线与碰撞都保留精确时刻，回到碰撞前会清除接触点', () => {
  const scenario=scenarioForVehicle('parallel-right','suv');
  const boundary={id:'replay-line',x:8.3,y:2.8,length:4,width:.08,heading:Math.PI/2};
  const sim=new Simulation({...scenario,boundaries:[...scenario.boundaries,boundary]});
  sim.setGear('D');
  runActions(sim,[{input:{},ticks:1,note:'松开踏板'},{input:{drive:true},ticks:650,note:'先越线，后碰到墙'}]);
  expect(sim.phase).toBe('failed');
  expect(sim.replay.marks.map(event=>event.kind)).toEqual(['crossing','collision']);
  const [crossing,collision]=sim.replay.marks;
  expect(sim.replay.at(crossing.time)?.lines.has(boundary.id)).toBe(true);
  expect(sim.replay.at(collision.time-.01)?.collision).toBeUndefined();
  expect(sim.replay.at(collision.time)?.collision).toEqual(sim.collision);
  expect(sim.replay.at(collision.time)?.vehicle.speed).toBe(0);
  sim.reset();
  expect(sim.replay.marks).toEqual([]);
  expect(sim.replay.duration).toBe(0);
  expect(sim.replay.at(0)?.vehicle).toEqual(sim.vehicle);
});

it('暂停期间不写入轨迹，回放时间轴停在暂停时刻', () => {
  const sim=new Simulation(scenarioForVehicle('parallel-right','suv'));
  runActions(sim,[{input:{drive:true},ticks:42,note:'起步'}]);
  sim.pause();
  const recorded=sim.replay.samples.length;
  runActions(sim,[{input:{drive:true},ticks:180,note:'暂停时仍按着踏板'}]);
  expect(sim.replay.duration).toBe(sim.elapsed);
  expect(sim.replay.samples).toHaveLength(recorded);
  expect(sim.replay.at(sim.elapsed)?.vehicle.speed).toBe(0);
  sim.resume();
  runActions(sim,[{input:{drive:true},ticks:42,note:'继续练习'}]);
  expect(sim.replay.duration).toBeGreaterThan(.7);
});

it('插值跨过正负 180° 时走短弧，挡位在换挡时刻才切换', () => {
  const replay=new ParkingReplay();
  const {vehicle}=new Simulation(scenarioForVehicle('parallel-left','suv'));
  replay.capture({time:0,vehicle:{...vehicle,x:0,heading:3.1,gear:'D'},lines:new Set()});
  replay.capture({time:1,vehicle:{...vehicle,x:1,heading:-3.1,gear:'R'},lines:new Set()});
  const sample=replay.at(.5)!;
  expect(sample.vehicle.x).toBeCloseTo(.5);
  expect(Math.abs(sample.vehicle.heading)).toBeCloseTo(Math.PI);
  expect(sample.vehicle.gear).toBe('D');
  expect(replay.at(1)?.vehicle.gear).toBe('R');
});

it('同一段的停早与补挪保留各自的精确回放和参考位置，重算单独编号', () => {
  const sim = new Simulation(scenarioForVehicle('parallel-right', 'suv'));
  const replay = sim.replay;
  const vehicle = { ...sim.vehicle, speed: 0 };
  const stop = { ...vehicle, x: vehicle.x - 1 };
  const route: RouteStep[] = [{ gear: 'R', wheelDegrees: 0, distance: 1, poses: [vehicle, stop] }];
  const early = { time: .04, vehicle: { ...stop, x: stop.x + .08 }, lines: new Set<string>() };
  replay.captureRouteStop(early, route, 0);
  replay.captureRouteStop({ time: .08, vehicle: stop, lines: new Set() }, route, 0);
  const revisedRoute: RouteStep[] = [{ ...route[0], poses: [stop, { ...stop, x: stop.x - .5 }], distance: .5 }];
  replay.captureRouteStop({ time: .11, vehicle: revisedRoute[0].poses[1], lines: new Set() }, revisedRoute, 0);
  expect(replay.routeStops.map(item => [item.routeNumber, item.stepNumber, item.time])).toEqual([[1, 1, .04], [1, 1, .08], [2, 1, .11]]);
  expect(replay.at(.04)?.vehicle).toEqual(early.vehicle);
  expect(replay.at(.08)?.vehicle).toEqual(stop);
  const targetX = stop.x;
  stop.x -= 1;
  expect(replay.routeStops[0].target.x).toBe(targetX);
  expect(replay.routeStops[2].target.x).toBe(targetX - .5);
  sim.reset();
  expect(replay.routeStops).toEqual([]);
});

it('长回放降采样后仍能精确跳到已记录的停车帧', () => {
  const sim = new Simulation(scenarioForVehicle('parallel-right', 'suv'));
  const replay = sim.replay;
  const vehicle = { ...sim.vehicle, x: sim.vehicle.x - .2 };
  const route: RouteStep[] = [{ gear: 'R', wheelDegrees: 0, distance: .2, poses: [sim.vehicle, vehicle] }];
  replay.captureRouteStop({ time: .07, vehicle, lines: new Set() }, route, 0);
  const lines = new Set<string>();
  for (let time = 1; time <= 18_000; time++) replay.capture({ time, vehicle: sim.vehicle, lines, force: true });
  expect(replay.samples.length).toBeLessThan(18_000);
  expect(replay.samples.find(frame => frame.time === .07)?.vehicle).toEqual(vehicle);
});

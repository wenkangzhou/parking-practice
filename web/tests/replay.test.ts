import { expect, it } from 'vitest';
import { ParkingReplay } from '../src/replay';
import { scenarioForVehicle, scenarios } from '../src/scenarios';
import { emptyInput, Simulation } from '../src/simulation';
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

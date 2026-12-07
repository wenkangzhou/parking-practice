import { expect, it } from 'vitest';
import { parkingCue, parkingSuggestions } from '../src/parking-coach';
import { scenarioForVehicle } from '../src/scenarios';
import { emptyInput, Simulation } from '../src/simulation';
import { getVehicleSpec } from '../src/vehicles';
import { routesForVehicle } from './reference-routes';

it.each(['parallel-right', 'reverse-bay-right', 'parallel-left', 'reverse-bay-left'] as const)('%s 引导随无碰撞路线经过四步，停稳后仍等待手动提交', id => {
  const scenario = scenarioForVehicle(id, 'suv', true, 'narrow');
  const sim = new Simulation(scenario);
  expect(parkingCue(sim).title).toContain(scenario.side === 'left' ? '向左打满' : '向右打满');
  const steps = new Set([parkingCue(sim).step]);
  const cueTitles = new Set<string>();
  for (const action of routesForVehicle('suv', Math.abs(scenario.spawn.y), scenario.side)[scenario.project]) {
    for (let i = 0; i < action.ticks; i++) {
      sim.step({ ...emptyInput(), ...action.input });
      if (i % 12 === 0) {
        const { step, title } = parkingCue(sim);
        if (step) steps.add(step);
        if (step === 3) cueTitles.add(title);
      }
    }
  }
  expect([...steps]).toEqual([1, 2, 3, 4]);
  if (scenario.project === 'parallel') {
    expect(cueTitles).toContain(scenario.side === 'left' ? '停稳后向右打满' : '停稳后向左打满');
  }
  expect(parkingCue(sim).title).toContain('停车完毕');
  expect(sim.result).toBeUndefined();
});

it('前进调整、压线和正在接近障碍时优先给出对应提醒', () => {
  const sim = new Simulation(scenarioForVehicle('parallel-right', 'suv'));
  sim.vehicle.gear = 'D';
  expect(parkingCue(sim).title).toContain('前进修正');
  sim.vehicle = { ...sim.vehicle, x: 8, speed: .4 };
  expect(parkingCue(sim).title).toContain('先刹车');
  sim.lines.add('bay-front');
  expect(parkingCue(sim).title).toContain('压线');
});

it('倒库复盘能区分库口外的车头和已入位但余量偏小的左侧', () => {
  const scenario = scenarioForVehicle('reverse-bay-right', 'suv');
  const sim = new Simulation(scenario);
  const { centerOffset } = getVehicleSpec('suv');
  const heading = scenario.target.heading;
  sim.vehicle = { ...sim.vehicle, x: 0, y: -2.1 - centerOffset, heading };
  sim.confirmParking();
  expect(parkingSuggestions(sim)[0]).toContain('车头还有 35 cm 在库口外');

  sim.reset();
  sim.vehicle = { ...sim.vehicle, x: -.3, y: -2.9 - centerOffset, heading };
  sim.confirmParking();
  expect(sim.result?.qualified).toBe(true);
  expect(parkingSuggestions(sim)[0]).toMatch(/车位左侧只剩 1[23] cm/);
});

it('碰撞建议引用本次碰撞部位，反向和越线给出不同建议', () => {
  const sim = new Simulation(scenarioForVehicle('parallel-right', 'suv'));
  sim.vehicle = { ...sim.vehicle, gear: 'D', x: 8, speed: .5 };
  for (let i = 0; i < 60 && sim.phase !== 'failed'; i++) sim.step({ ...emptyInput(), drive: true });
  expect(sim.phase).toBe('failed');
  expect(parkingSuggestions(sim)[0]).toContain('车头外摆');

  sim.reset();
  sim.vehicle = { ...sim.vehicle, x: getVehicleSpec('suv').centerOffset, y: 0, heading: Math.PI };
  sim.crossings = 2;
  sim.confirmParking();
  expect(parkingSuggestions(sim)).toEqual([expect.stringContaining('180.0°'), expect.stringContaining('越线 2 次')]);
});

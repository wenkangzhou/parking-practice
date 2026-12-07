import { expect, it } from 'vitest';
import { predictGuides } from '../src/guides';
import { scenarioForVehicle } from '../src/scenarios';
import { carRect, corners, emptyInput, Simulation } from '../src/simulation';

it.each(['parallel', 'reverse-bay'] as const)('%s 的场地、车位和倒车辅助线随方向镜像', project => {
  const right = new Simulation(scenarioForVehicle(`${project}-right`, 'suv', true, 'narrow'));
  const left = new Simulation(scenarioForVehicle(`${project}-left`, 'suv', true, 'narrow'));
  expect(left.scenario.road?.width).toBe(right.scenario.road?.width);
  expect(left.scenario.target.y).toBe(-right.scenario.target.y);
  expect(left.scenario.target.heading).toBe(-right.scenario.target.heading);
  expect(left.scenario.view.minY).toBe(-right.scenario.view.maxY);
  expect(left.scenario.obstacles.map(({ y }) => y)).toEqual(right.scenario.obstacles.map(({ y }) => -y));
  expect(left.scenario.boundaries.map(({ y }) => y)).toEqual(right.scenario.boundaries.map(({ y }) => -y));

  // Use opposite steering input from the native R-gear spawn on each side.
  const rightGuide = predictGuides({ ...right.vehicle, steering: -.5 }, right.scenario.obstacles);
  const leftGuide = predictGuides({ ...left.vehicle, steering: .5 }, left.scenario.obstacles);
  expect(leftGuide.samples).toHaveLength(rightGuide.samples.length);
  expect(rightGuide.samples.length).toBeGreaterThan(1);
  rightGuide.samples.forEach((sample, i) => {
    const reflected = leftGuide.samples[i];
    expect(reflected.vehicle.x).toBeCloseTo(sample.vehicle.x);
    expect(reflected.vehicle.y).toBeCloseTo(-sample.vehicle.y);
    expect(reflected.left.x).toBeCloseTo(sample.right.x);
    expect(reflected.left.y).toBeCloseTo(-sample.right.y);
  });
});

it('侧方左侧撞到对侧路沿时，接触点、车角和复盘左右余量正确对应', () => {
  const right = new Simulation(scenarioForVehicle('parallel-right', 'suv', false));
  const left = new Simulation(scenarioForVehicle('parallel-left', 'suv', false));
  const approach = { ...right.vehicle, heading: .28, x: 0, y: 0, gear: 'D' as const, speed: .5 };
  const farCurb = right.scenario.obstacles.find(obstacle => obstacle.id === 'top')!;
  const bodyExtent = Math.max(...corners(carRect(approach)).map(point => point.y));
  const y = farCurb.y - farCurb.width / 2 - bodyExtent - .03;
  right.vehicle = { ...approach, y };
  left.vehicle = { ...approach, y: -y, heading: -approach.heading };
  for (const sim of [right, left]) {
    for (let i = 0; i < 60 && sim.phase !== 'failed'; i++) sim.step({ ...emptyInput(), drive: true });
    expect(sim.phase).toBe('failed');
    expect(sim.result?.score).toBe(0);
  }
  expect(right.collision?.part).toBe('左前角');
  expect(left.collision?.part).toBe('右前角');
  expect(left.collision?.point.y).toBeCloseTo(-right.collision!.point.y);
  expect(left.collision?.point.x).toBeCloseTo(right.collision!.point.x);
  expect(left.clearances.left).toBeCloseTo(right.clearances.right);
  expect(left.clearances.right).toBeCloseTo(right.clearances.left);
  expect(left.clearances.front).toBeCloseTo(right.clearances.front);
});

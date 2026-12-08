import { expect, it } from 'vitest';
import { findParkingRoute } from '../src/parking-route';
import { predictVehicle } from '../src/guides';
import { scenarioForVehicle } from '../src/scenarios';
import { carRect, intersects, isInside, normalizeAngle, Simulation, type Vehicle } from '../src/simulation';

it.each([
  ['parallel-right', { x: -1.2, y: 2.45, heading: 0 }],
  ['parallel-left', { x: -1.2, y: -2.45, heading: 0 }],
  ['reverse-bay-right', undefined],
  ['reverse-bay-left', undefined],
] as const)('%s 从当前位置给出可执行的分段路线', (id, position) => {
  const scenario = scenarioForVehicle(id, 'suv');
  const initial: Vehicle = { ...new Simulation(scenario).vehicle, ...position, steering: -.47 };
  const steps = findParkingRoute(initial, scenario);
  expect(steps?.length).toBeGreaterThan(0);
  let pose = initial;
  for (const step of steps!) {
    const from = step.poses[0];
    expect(from.x).toBeCloseTo(pose.x);
    expect(from.y).toBeCloseTo(pose.y);
    expect(normalizeAngle(from.heading - pose.heading)).toBeCloseTo(0);
    for (let distance = .01; distance < step.distance; distance += .01) {
      const body = carRect(predictVehicle(from, distance));
      expect(scenario.obstacles.some(obstacle => intersects(body, obstacle))).toBe(false);
      expect(scenario.boundaries.some(line => !line.entry && intersects(body, line))).toBe(false);
    }
    pose = step.poses.at(-1)!;
  }
  expect(isInside(carRect(pose), scenario.target)).toBe(true);
  expect(Math.abs(normalizeAngle(pose.heading - scenario.target.heading))).toBeLessThan(5 * Math.PI / 180);
  if (position) expect(steps![0].gear).toBe('D');
});

it('已停稳入位时无需推荐移动，重叠在实体内时不画虚构路线', () => {
  const scenario = scenarioForVehicle('parallel-right', 'suv');
  const vehicle = new Simulation(scenario).vehicle;
  expect(findParkingRoute({ ...vehicle, x: -1.45, y: 0 }, scenario)).toEqual([]);
  expect(findParkingRoute({ ...vehicle, x: 5, y: 0 }, scenario)).toBeUndefined();
});

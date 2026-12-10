import { expect, it } from 'vitest';
import { findCurbRoute, findParkingRoute } from '../src/parking-route';
import { curbClearances } from '../src/curb-clearance';
import { predictVehicle } from '../src/guides';
import { scenarioForVehicle } from '../src/scenarios';
import { carRect, intersects, isInside, normalizeAngle, Simulation, type Vehicle } from '../src/simulation';
import { getVehicleSpec } from '../src/vehicles';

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

it.each([
  ['parallel-right', 'suv', true, .44, -.09, -4.8],
  ['parallel-left', 'suv', true, .44, .09, 4.8],
  ['parallel-right', 'suv', true, 0, 0, 0],
  ['parallel-left', 'sedan', false, 0, 0, 0],
  ['parallel-right', 'suv', true, -.43, .18, 0],
] as const)('%s %s 贴边微调时摆正，并在路沿留出余量', (id, model, cars, x, y, degrees) => {
  const scenario = scenarioForVehicle(id, model, cars);
  const heading = degrees * Math.PI / 180;
  const {centerOffset} = getVehicleSpec(model);
  const initial = { ...new Simulation(scenario, model).vehicle, heading, x: x - centerOffset * Math.cos(heading), y: y - centerOffset * Math.sin(heading) };
  const startGaps = curbClearances(carRect(initial), scenario);
  if (degrees) expect(startGaps.rear - startGaps.front).toBeCloseTo(.41, 2);

  const result = findCurbRoute(initial, scenario);
  expect(result.status).toBe('route');
  if (result.status !== 'route') return;
  expect(result.steps.length).toBeLessThanOrEqual(x === -.43 ? 9 : 3);
  let pose = initial;
  for (const step of result.steps) {
    const from = step.poses[0];
    expect(from.x).toBeCloseTo(pose.x);
    expect(from.y).toBeCloseTo(pose.y);
    for (let distance = 0; distance <= step.distance; distance += .01) {
      const body = carRect(predictVehicle(from, distance));
      expect(scenario.obstacles.some(obstacle => intersects(body, obstacle))).toBe(false);
      expect(scenario.boundaries.some(line => !line.entry && intersects(body, line))).toBe(false);
    }
    pose = step.poses.at(-1)!;
  }
  const body = carRect(pose);
  const gaps = curbClearances(body, scenario);
  expect(isInside(body, scenario.target)).toBe(true);
  expect(gaps.front).toBeCloseTo(gaps.rear, 3);
  expect(gaps.front).toBeGreaterThan(.12);
  expect(gaps.front).toBeLessThanOrEqual(.30);
  expect(gaps.rear).toBeLessThan(startGaps.rear);
});

it('贴边微调要求完整入位，已经贴近时无需继续挪动', () => {
  const scenario = scenarioForVehicle('parallel-right', 'suv');
  const vehicle = new Simulation(scenario).vehicle;
  expect(findCurbRoute(vehicle, scenario)).toEqual({status:'outside'});
  expect(findCurbRoute({...vehicle, x:-1.45, y:-.20}, scenario)).toEqual({status:'already'});
});

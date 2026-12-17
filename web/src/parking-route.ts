import { predictVehicle } from './guides';
import { carRect, intersects, isInside, normalizeAngle, type Rect, type Scenario, type Vehicle } from './simulation';
import { STEERING_PRESETS, wheelToSteering } from './steering';
import { getVehicleSpec } from './vehicles';
import { assessCurbPractice, curbClearances, CURB_PRACTICE_GOAL } from './curb-clearance';

export type RouteStep = {
  gear: Vehicle['gear']; wheelDegrees: number; distance: number; poses: Vehicle[];
};
export type RouteGoal = 'parking' | 'curb';
export type RouteResult = { status: 'route'; steps: RouteStep[] } | { status: 'already' | 'outside' | 'unavailable' };
export type RouteRequest = { vehicle: Vehicle; scenario: Scenario; goal: RouteGoal };

type SearchNode = {
  pose: Vehicle; parent?: SearchNode; degrees: number; distance: number; cost: number; priority: number;
};

class OpenRoutes {
  private values: SearchNode[] = [];

  push(node: SearchNode) {
    const values = this.values;
    let index = values.length;
    values.push(node);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (values[parent].priority <= node.priority) break;
      values[index] = values[parent];
      index = parent;
    }
    values[index] = node;
  }

  pop() {
    const values = this.values;
    const first = values[0];
    const last = values.pop();
    if (!last || !values.length) return first;
    let index = 0;
    while (index * 2 + 1 < values.length) {
      let child = index * 2 + 1;
      if (values[child + 1] && values[child + 1].priority < values[child].priority) child++;
      if (last.priority <= values[child].priority) break;
      values[index] = values[child];
      index = child;
    }
    values[index] = last;
    return first;
  }
}

const wheelAngles = [0, ...[...STEERING_PRESETS].reverse().flatMap(({degrees}) => [degrees, -degrees])];
const sampleSpacing = .045;

function sampleMove(start: Vehicle, distance: number) {
  const count = Math.ceil(distance / sampleSpacing);
  return Array.from({ length: count }, (_, i) => predictVehicle(start, distance * (i + 1) / count));
}

function makeSteps(node: SearchNode): RouteStep[] {
  const moves: SearchNode[] = [];
  for (let move = node; move.parent; move = move.parent) moves.push(move);
  const steps: RouteStep[] = [];
  for (const move of moves.reverse()) {
    const start = { ...move.parent!.pose, gear: move.pose.gear, steering: move.pose.steering };
    const poses = sampleMove(start, move.distance);
    const prior = steps.at(-1);
    if (prior?.gear === start.gear && prior.wheelDegrees === move.degrees) {
      prior.distance += move.distance;
      prior.poses.push(...poses);
    } else {
      steps.push({ gear: start.gear, wheelDegrees: move.degrees, distance: move.distance, poses: [start, ...poses] });
    }
  }
  return steps;
}

const curbGoal = .23;
const curbActions = (['D', 'R'] as const).flatMap(gear => wheelAngles.map(wheelDegrees => ({
  gear, wheelDegrees, steering: wheelToSteering(wheelDegrees),
})));
type CurbAction = typeof curbActions[number];

export function findCurbRoute(vehicle: Vehicle, scenario: Scenario): RouteResult {
  const initial = carRect(vehicle);
  if (scenario.project !== 'parallel' || !isInside(initial, scenario.target, 0)) return { status: 'outside' };

  const initialGaps = curbClearances(initial, scenario);
  const closeEnough = .28;
  const alreadyParked = scenario.curbExercise ? assessCurbPractice(initial, scenario).met
    : Math.max(initialGaps.front, initialGaps.rear) <= closeEnough &&
      Math.abs(normalizeAngle(vehicle.heading - scenario.target.heading)) <= Math.PI / 120;
  if (alreadyParked) return { status: 'already' };

  const blockers = [...scenario.obstacles, ...scenario.boundaries.filter(line => !line.entry)];
  if (blockers.some(rect => intersects(initial, rect))) return { status: 'unavailable' };
  const steps: RouteStep[] = [];
  let pose = vehicle;
  // A centered or wide gap can take another short correction after the car is straight.
  for (let adjustment = 0; adjustment < 3; adjustment++) {
    const moves = findCurbManeuver(pose, scenario, blockers);
    if (!moves) break;
    steps.push(...moves);
    pose = moves.at(-1)!.poses.at(-1)!;
    if (curbClearances(carRect(pose), scenario).front <= closeEnough) break;
  }
  return steps.length ? { status: 'route', steps } : { status: 'unavailable' };
}

function findCurbManeuver(vehicle: Vehicle, scenario: Scenario, blockers: readonly Rect[]) {
  const target = scenario.target;
  const spec = getVehicleSpec(vehicle.modelId);
  const headingError = (pose: Vehicle) => normalizeAngle(pose.heading - target.heading);
  const initial = carRect(vehicle);
  const margin = .05;
  // Let a legal but tight starting pose move out of its existing clearance margin.
  const limits = blockers.map(rect => ({ rect, padding: intersects(initial, rect, margin) ? 0 : margin }));

  const withAction = (pose: Vehicle, action: CurbAction) => ({
    ...pose, speed: 0, gear: action.gear, steering: action.steering,
  });
  const clear = (pose: Vehicle) => {
    const body = carRect(pose);
    return limits.every(({rect, padding}) => !intersects(body, rect, padding));
  };
  const gaps = curbClearances(initial, scenario);
  const initialGap = (gaps.front + gaps.rear) / 2;
  const minimumGap = scenario.curbExercise ? CURB_PRACTICE_GOAL.minGap : .12;
  const endGapLimit = Math.max(.26, initialGap - .055);
  let best: { score: number; steps: RouteStep[] } | undefined;
  function finish(pose: Vehicle, prior: RouteStep[], traveled: number) {
    for (const action of curbActions) {
      if (action.wheelDegrees === 0 || sameAction(prior.at(-1), action)) continue;
      const curvature = Math.tan(action.steering) / spec.wheelbase * (action.gear === 'D' ? 1 : -1);
      const distance = -headingError(pose) / curvature;
      if (distance < .06 || distance > 1.40) continue;
      const start = withAction(pose, action);
      const end = carRect(predictVehicle(start, distance));
      const { front: gap } = curbClearances(end, scenario);
      if (gap < minimumGap || gap > endGapLimit || !isInside(end, target, .10)) continue;
      const score = traveled + distance + .45 * prior.length + 16 * Math.abs(gap - curbGoal) + (gap > .30 ? 4 : 0);
      if (best && score >= best.score) continue;
      const poses = sampleMove(start, distance);
      if (poses.every(clear)) best = { score, steps: [...prior, { gear: action.gear, wheelDegrees: action.wheelDegrees, distance, poses: [start, ...poses] }] };
    }
  }

  function tryMoves(pose: Vehicle, prior: RouteStep[], traveled: number) {
    for (const action of curbActions) {
      if (sameAction(prior.at(-1), action)) continue;
      const start = withAction(pose, action);
      const poses = [start];
      // Short arcs let the driver stop and change the preset without a long reposition.
      for (let i = 1; i <= 30; i++) {
        const distance = i * .04;
        const next = predictVehicle(start, distance);
        if (Math.abs(headingError(next)) > Math.PI / 9 || !clear(next)) break;
        poses.push(next);
        if (i % 2 !== 0) continue;
        const steps = [...prior, { gear: action.gear, wheelDegrees: action.wheelDegrees, distance, poses: [...poses] }];
        finish(next, steps, traveled + distance);
        if (prior.length === 0) tryMoves(next, steps, distance);
      }
    }
  }

  finish(vehicle, [], 0);
  tryMoves(vehicle, [], 0);
  return best?.steps;
}

function sameAction(step: RouteStep | undefined, action: CurbAction) {
  return step?.gear === action.gear && step.wheelDegrees === action.wheelDegrees;
}

export function findParkingRoute(vehicle: Vehicle, scenario: Scenario): RouteStep[] | undefined {
  const target = scenario.target;
  const spec = getVehicleSpec(vehicle.modelId);
  const bodyRadius = Math.hypot(spec.length, spec.width) / 2;
  const forbidden = scenario.boundaries.filter(line => !line.entry);
  const obstacles = scenario.obstacles.map(rect => ({ rect, radius: Math.hypot(rect.length, rect.width) / 2 }));
  const touches = (body: Rect, rect: Rect, radius: number, margin = 0) =>
    Math.abs(body.x - rect.x) <= bodyRadius + radius + margin &&
    Math.abs(body.y - rect.y) <= bodyRadius + radius + margin && intersects(body, rect, margin);
  const targetX = target.x - spec.centerOffset * Math.cos(target.heading);
  const targetY = target.y - spec.centerOffset * Math.sin(target.heading);
  const centerDistance = (pose: Vehicle) => Math.hypot(pose.x - targetX, pose.y - targetY);
  const angle = (pose: Vehicle) => Math.abs(normalizeAngle(pose.heading - target.heading));
  const heuristic = (pose: Vehicle) => centerDistance(pose) + 3 * angle(pose);
  const inBay = (pose: Vehicle) => angle(pose) <= 4 * Math.PI / 180 && isInside(carRect(pose), target, .10);
  const stateKey = (pose: Vehicle) => `${Math.round(pose.x / .22)}:${Math.round(pose.y / .22)}:${Math.round(normalizeAngle(pose.heading) / .11)}:${pose.gear}`;

  if (obstacles.some(({rect, radius}) => touches(carRect(vehicle), rect, radius))) return undefined;
  if (inBay(vehicle)) return [];
  const open = new OpenRoutes();
  const costs = new Map<string, number>();
  const start: SearchNode = { pose: { ...vehicle, speed: 0 }, degrees: NaN, distance: 0, cost: 0, priority: 0 };
  open.push(start);
  let closestGoal: SearchNode | undefined;

  for (let expanded = 0; expanded < 12_000; expanded++) {
    const node = open.pop();
    if (!node) break;
    if (node.cost > (costs.get(stateKey(node.pose)) ?? Infinity)) continue;
    if (inBay(node.pose)) {
      if (centerDistance(node.pose) <= .47) return makeSteps(node);
      closestGoal ??= node;
      if (expanded > 3000) return makeSteps(closestGoal);
    }

    const body = carRect(node.pose);
    const touchingAtStart = new Set(forbidden.filter(line => intersects(body, line)));
    const closeToGoal = centerDistance(node.pose) < 3.5;
    for (const gear of ['R', 'D'] as const) for (const degrees of wheelAngles) {
      const turning = { ...node.pose, gear, steering: wheelToSteering(degrees) };
      const maxDistance = closeToGoal ? .72 : .9;
      const count = Math.ceil(maxDistance / sampleSpacing);
      const remainingLines = new Set(touchingAtStart);
      for (let i = 1; i <= count; i++) {
        const distance = maxDistance * i / count;
        const pose = predictVehicle(turning, distance);
        pose.heading = normalizeAngle(pose.heading);
        const footprint = carRect(pose);
        if (obstacles.some(({ rect, radius }) => touches(footprint, rect, radius, .05))) break;
        // An already crossed line may be cleared. Subsequent moves cannot re-enter it.
        let crossed = false;
        for (const line of forbidden) {
          if (!intersects(footprint, line)) remainingLines.delete(line);
          else if (!remainingLines.has(line)) crossed = true;
        }
        if (crossed) break;
        if (i !== count && !(closeToGoal && i === Math.floor(count / 2))) continue;
        const cost = node.cost + distance + (gear !== node.pose.gear ? .95 : 0) + (degrees !== node.degrees ? .65 : 0);
        const key = stateKey(pose);
        if (cost >= (costs.get(key) ?? Infinity)) continue;
        costs.set(key, cost);
        open.push({ pose, parent: node, degrees, distance, cost, priority: cost + 2.1 * heuristic(pose) });
      }
    }
  }
  return closestGoal ? makeSteps(closestGoal) : undefined;
}

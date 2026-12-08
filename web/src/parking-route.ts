import { predictVehicle } from './guides';
import { carRect, intersects, isInside, normalizeAngle, type Rect, type Scenario, type Vehicle } from './simulation';
import { STEERING_PRESETS, wheelToSteering } from './steering';
import { getVehicleSpec } from './vehicles';

export type RouteStep = {
  gear: Vehicle['gear']; wheelDegrees: number; distance: number; poses: Vehicle[];
};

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

function makeSteps(node: SearchNode): RouteStep[] {
  const moves: SearchNode[] = [];
  for (let move = node; move.parent; move = move.parent) moves.push(move);
  const steps: RouteStep[] = [];
  for (const move of moves.reverse()) {
    const start = { ...move.parent!.pose, gear: move.pose.gear, steering: move.pose.steering };
    const count = Math.ceil(move.distance / sampleSpacing);
    const poses = Array.from({ length: count }, (_, i) => predictVehicle(start, move.distance * (i + 1) / count));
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

import type { RouteStep } from './parking-route';
import { COAST_DECELERATION, normalizeAngle, type Vehicle } from './simulation';
import { describeSteering, wheelToSteering } from './steering';

const headingTolerance = 2 * Math.PI / 180;
const centimeters = (meters: number) => Math.round(meters * 100);

function projectOntoStep(vehicle: Vehicle, step: RouteStep) {
  let closestDistance = Infinity;
  let remaining = 0, headingError = 0, distanceToEnd = 0;
  for (let i = step.poses.length - 1; i > 0; i--) {
    const from = step.poses[i - 1], to = step.poses[i];
    const dx = to.x - from.x, dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) continue;
    const x = vehicle.x - from.x, y = vehicle.y - from.y;
    const fraction = Math.max(0, Math.min(1, (x * dx + y * dy) / (length * length)));
    const distance = Math.hypot(x - fraction * dx, y - fraction * dy);
    if (distance < closestDistance) {
      closestDistance = distance;
      remaining = distanceToEnd + (1 - fraction) * length;
      const heading = from.heading + fraction * normalizeAngle(to.heading - from.heading);
      headingError = Math.abs(normalizeAngle(vehicle.heading - heading));
    }
    distanceToEnd += length;
  }
  return { closestDistance, remaining, headingError };
}

export type RouteVoiceCue = 'release' | 'replan' | 'step';
type FollowCue = { kind: 'reached' | 'warning' | 'distance'; message: string; voice?: Exclude<RouteVoiceCue, 'step'> };

export function routeTurnLabel(wheelDegrees: number) {
  return wheelDegrees ? describeSteering(wheelToSteering(wheelDegrees)).split(' · ')[0] : '回正';
}

function stopCue(message: string, driveHeld: boolean): FollowCue {
  return driveHeld
    ? { kind: 'warning', message: `${message}，松开踏板。`, voice: 'release' }
    : { kind: 'warning', message: `${message}，等车停稳。` };
}

export function routeStopOffset(vehicle: Vehicle, target: Vehicle) {
  const dx = vehicle.x - target.x, dy = vehicle.y - target.y;
  const c = Math.cos(target.heading), s = Math.sin(target.heading);
  return {
    distance: Math.hypot(dx, dy),
    along: (dx * c + dy * s) * (target.gear === 'D' ? 1 : -1),
    lateral: Math.abs(dy * c - dx * s),
    angle: Math.abs(normalizeAngle(vehicle.heading - target.heading)),
  };
}

export function routeFollowCue(vehicle: Vehicle, step: RouteStep, driveHeld: boolean): FollowCue {
  const end = step.poses.at(-1)!;
  const tolerance = Math.min(.05, step.distance / 4);
  const stop = routeStopOffset(vehicle, end);
  const waitingForStop = vehicle.speed !== 0 || driveHeld;
  if (stop.distance <= tolerance && stop.angle <= headingTolerance) {
    if (!waitingForStop) return { kind: 'reached', message: '已到本段停点。' };
    return stopCue('到停点了', driveHeld);
  }

  const { closestDistance, remaining, headingError } = projectOntoStep(vehicle, step);
  const beyond = stop.along;
  if (remaining < .01 && beyond > tolerance) {
    return { kind: 'warning', voice: 'replan', message: waitingForStop ? '已过停点，先停稳。' : `已过停点约 ${centimeters(beyond)} cm，点「重算」。` };
  }
  if (closestDistance > .16 || headingError > .12 || remaining < .01) {
    return { kind: 'warning', voice: 'replan', message: waitingForStop ? '偏离本段路线，先停稳。' : '偏离本段路线，点「重算」。' };
  }
  if (vehicle.gear !== step.gear) {
    const changeGear = `这段要挂 ${step.gear} 挡。`;
    return { kind: 'warning', message: waitingForStop ? `先停稳。${changeGear}` : `现在是 ${vehicle.gear} 挡，${changeGear}` };
  }
  const steering = wheelToSteering(step.wheelDegrees);
  if (Math.abs(vehicle.steering - steering) > headingTolerance) {
    const turn = step.wheelDegrees ? routeTurnLabel(step.wheelDegrees) : '把方向回正';
    return { kind: 'warning', message: waitingForStop ? `先停稳，再${turn}。` : `这段需要${turn}，到位再踩踏板。` };
  }
  const speed = Math.abs(vehicle.speed);
  // Allow a short response window and the simulator's coasting distance after pedal release.
  const releaseDistance = speed * .25 + speed * speed / (2 * COAST_DECELERATION);
  if (speed > 0 && remaining <= Math.max(tolerance, releaseDistance)) {
    return stopCue('接近停点', driveHeld);
  }
  return { kind: 'distance', message: `还差约 ${centimeters(remaining)} cm${waitingForStop ? '' : '，可以慢慢挪'}。` };
}

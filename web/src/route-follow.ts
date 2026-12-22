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

type FollowCue = { kind: 'reached' | 'warning' | 'distance'; message: string };

export function routeFollowCue(vehicle: Vehicle, step: RouteStep, driveHeld: boolean): FollowCue {
  const end = step.poses.at(-1)!;
  const tolerance = Math.min(.05, step.distance / 4);
  const dx = vehicle.x - end.x, dy = vehicle.y - end.y;
  const stopAngle = Math.abs(normalizeAngle(vehicle.heading - end.heading));
  const waitingForStop = vehicle.speed !== 0 || driveHeld;
  if (Math.hypot(dx, dy) <= tolerance && stopAngle <= headingTolerance) {
    if (!waitingForStop) return { kind: 'reached', message: '已到本段停点。' };
    return { kind: 'warning', message: driveHeld ? '到停点了，松开踏板。' : '到停点了，等车停稳。' };
  }

  const { closestDistance, remaining, headingError } = projectOntoStep(vehicle, step);
  const beyond = (dx * Math.cos(end.heading) + dy * Math.sin(end.heading)) * (step.gear === 'D' ? 1 : -1);
  if (remaining < .01 && beyond > tolerance) {
    return { kind: 'warning', message: waitingForStop ? '已过停点，先停稳。' : `已过停点约 ${centimeters(beyond)} cm，点「重算」。` };
  }
  if (closestDistance > .16 || headingError > .12 || remaining < .01) {
    return { kind: 'warning', message: waitingForStop ? '偏离本段路线，先停稳。' : '偏离本段路线，点「重算」。' };
  }
  if (vehicle.gear !== step.gear) {
    const changeGear = `这段要挂 ${step.gear} 挡。`;
    return { kind: 'warning', message: waitingForStop ? `先停稳。${changeGear}` : `现在是 ${vehicle.gear} 挡，${changeGear}` };
  }
  const steering = wheelToSteering(step.wheelDegrees);
  if (Math.abs(vehicle.steering - steering) > headingTolerance) {
    const turn = step.wheelDegrees ? describeSteering(steering).split(' · ')[0] : '把方向回正';
    return { kind: 'warning', message: waitingForStop ? `先停稳，再${turn}。` : `这段需要${turn}，到位再踩踏板。` };
  }
  const speed = Math.abs(vehicle.speed);
  // Allow a short response window and the simulator's coasting distance after pedal release.
  const releaseDistance = speed * .25 + speed * speed / (2 * COAST_DECELERATION);
  if (speed > 0 && remaining <= Math.max(tolerance, releaseDistance)) {
    return { kind: 'warning', message: driveHeld ? '接近停点，松开踏板。' : '接近停点，等车停稳。' };
  }
  return { kind: 'distance', message: `还差约 ${centimeters(remaining)} cm${waitingForStop ? '' : '，可以慢慢挪'}。` };
}

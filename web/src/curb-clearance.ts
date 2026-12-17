import { corners, isInside, normalizeAngle, type Point, type Rect, type Scenario } from './simulation';

export const CURB_PRACTICE_GOAL = { minGap: .15, maxGap: .30, maxAngle: 2 };

// In the parallel scenarios the inner curb face coincides with this side of the bay.
export function curbClearances(body: Rect, scenario: Scenario) {
  const target = scenario.target;
  const sign = scenario.side === 'right' ? 1 : -1;
  const inward = { x: -Math.sin(target.heading) * sign, y: Math.cos(target.heading) * sign };
  const gap = (point: Point) =>
    target.width / 2 + (point.x - target.x) * inward.x + (point.y - target.y) * inward.y;
  const [rearRight, frontRight, frontLeft, rearLeft] = corners(body);
  return {
    front: Math.min(gap(frontRight), gap(frontLeft)),
    rear: Math.min(gap(rearRight), gap(rearLeft)),
  };
}

export function assessCurbPractice(body: Rect, scenario: Scenario) {
  const { front, rear } = curbClearances(body, scenario);
  const angle = Math.abs(normalizeAngle(body.heading - scenario.target.heading)) * 180 / Math.PI;
  const inside = isInside(body, scenario.target);
  const { minGap, maxGap, maxAngle } = CURB_PRACTICE_GOAL;
  const met = inside && angle <= maxAngle && Math.min(front, rear) >= minGap && Math.max(front, rear) <= maxGap;
  return { front, rear, angle, inside, met };
}

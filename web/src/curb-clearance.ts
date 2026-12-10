import { corners, type Point, type Rect, type Scenario } from './simulation';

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

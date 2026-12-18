import { carRect, intersects, type Obstacle, type Point, type Vehicle } from './simulation';
import { getVehicleSpec } from './vehicles';

export const GUIDE_DISTANCE = 7;
export const GUIDE_DISTANCES = [.5, 1, GUIDE_DISTANCE] as const;
export type GuideDistance = typeof GUIDE_DISTANCES[number];
const GUIDE_STEP = .05;
export type GuideSample = { distance: number; vehicle: Vehicle; left: Point; right: Point };
export type GuidePrediction = {
  samples: GuideSample[];
  collision?: { distance: number; obstacleId: string; vehicle: Vehicle };
};

// Exact constant-curvature solution of the same rear-axle model used for driving.
export function predictVehicle(vehicle: Vehicle, distance: number): Vehicle {
  const signedDistance = distance * (vehicle.gear === 'D' ? 1 : -1);
  const curvature = Math.tan(vehicle.steering) / getVehicleSpec(vehicle.modelId).wheelbase;
  const heading = vehicle.heading + curvature * signedDistance;
  if (Math.abs(curvature) < 1e-8) {
    return { ...vehicle, x: vehicle.x + signedDistance * Math.cos(vehicle.heading), y: vehicle.y + signedDistance * Math.sin(vehicle.heading), heading };
  }
  return {
    ...vehicle,
    x: vehicle.x + (Math.sin(heading) - Math.sin(vehicle.heading)) / curvature,
    y: vehicle.y + (Math.cos(vehicle.heading) - Math.cos(heading)) / curvature,
    heading,
  };
}

export function predictGuides(vehicle: Vehicle, obstacles: readonly Obstacle[] = []): GuidePrediction {
  const samples: GuideSample[] = [];
  const spec = getVehicleSpec(vehicle.modelId);
  const axleOffset = vehicle.gear === 'D' ? spec.wheelbase : 0;
  const halfTrack = spec.trackWidth / 2;
  for (let i = 0; i <= Math.round(GUIDE_DISTANCE / GUIDE_STEP); i++) {
    const distance = i * GUIDE_STEP;
    const pose = predictVehicle(vehicle, distance);
    const body = carRect(pose);
    const hit = obstacles.find(obstacle => intersects(body, obstacle));
    if (hit) return { samples, collision: { distance, obstacleId: hit.id, vehicle: pose } };

    const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
    const x = pose.x + axleOffset * c, y = pose.y + axleOffset * s;
    samples.push({
      distance, vehicle: pose,
      left: { x: x - halfTrack * s, y: y + halfTrack * c },
      right: { x: x + halfTrack * s, y: y - halfTrack * c },
    });
  }
  return { samples };
}

export function guideTarget({ samples }: GuidePrediction, distance: GuideDistance): GuideSample | undefined {
  const index = Math.min(Math.round(distance / GUIDE_STEP), samples.length - 1);
  return index > 0 ? samples[index] : undefined;
}

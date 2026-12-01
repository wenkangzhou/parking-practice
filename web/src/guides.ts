import { CAR, carRect, intersects, type Obstacle, type Point, type Vehicle } from './simulation';

export const GUIDE_DISTANCE = 3;
export const GUIDE_MARKERS = [0.5, 1, 2, 3] as const;
export type GuideSample = { distance: number; vehicle: Vehicle; left: Point; right: Point };
export type GuidePrediction = {
  samples: GuideSample[];
  markers: GuideSample[];
  collision?: { distance: number; obstacleId: string; vehicle: Vehicle };
};

// Exact constant-curvature solution of the same rear-axle model used for driving.
export function predictVehicle(vehicle: Vehicle, distance: number): Vehicle {
  const signedDistance = distance * (vehicle.gear === 'D' ? 1 : -1);
  const curvature = Math.tan(vehicle.steering) / CAR.wheelbase;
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

function sample(vehicle: Vehicle, distance: number): GuideSample {
  const pose = predictVehicle(vehicle, distance);
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const leadingEdge = vehicle.gear === 'D' ? CAR.length - CAR.rearOverhang : -CAR.rearOverhang;
  const center = { x: pose.x + leadingEdge * c, y: pose.y + leadingEdge * s };
  return {
    distance, vehicle: pose,
    left: { x: center.x - CAR.width / 2 * s, y: center.y + CAR.width / 2 * c },
    right: { x: center.x + CAR.width / 2 * s, y: center.y - CAR.width / 2 * c },
  };
}

export function predictGuides(vehicle: Vehicle, obstacles: readonly Obstacle[] = []): GuidePrediction {
  const samples: GuideSample[] = [];
  let collision: GuidePrediction['collision'];
  for (let i = 0; i <= 60; i++) {
    const next = sample(vehicle, i * GUIDE_DISTANCE / 60);
    samples.push(next);
    const hit = obstacles.find(obstacle => intersects(carRect(next.vehicle), obstacle));
    if (hit) { collision = { distance: next.distance, obstacleId: hit.id, vehicle: next.vehicle }; break; }
  }
  const end = collision?.distance ?? GUIDE_DISTANCE;
  return {
    samples,
    markers: GUIDE_MARKERS.filter(distance => distance <= end + 1e-8).map(distance => sample(vehicle, distance)),
    collision,
  };
}

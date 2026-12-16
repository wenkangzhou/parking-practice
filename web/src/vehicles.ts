export const VEHICLE_MODELS = {
  suv: {
    id: 'suv', name: 'SUV', length: 4.9, width: 1.95, height: 1.78,
    wheelbase: 2.9, trackWidth: 1.885, rearOverhang: 1, centerOffset: 1.45,
    maxSteering: 32 * Math.PI / 180, maxSpeed: 2 / 3.6,
  },
  sedan: {
    id: 'sedan', name: '轿车', length: 4.5, width: 1.8, height: 1.45,
    wheelbase: 2.7, trackWidth: 1.74, rearOverhang: .9, centerOffset: 1.35,
    maxSteering: 32 * Math.PI / 180, maxSpeed: 2 / 3.6,
  },
} as const;
export type VehicleModelId = keyof typeof VEHICLE_MODELS;
export type VehicleSpec = typeof VEHICLE_MODELS[VehicleModelId];
export const DEFAULT_VEHICLE: VehicleModelId = 'suv';
export const getVehicleSpec = (id: VehicleModelId) => VEHICLE_MODELS[id];

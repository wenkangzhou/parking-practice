import { CAR } from './simulation';

// These are this simulator's steering-wheel settings, not a real car specification.
export const MAX_WHEEL_DEGREES = 540;
export const STEERING_PRESETS = [
  { label: '半圈', degrees: 180 },
  { label: '一圈', degrees: 360 },
  { label: '打满', degrees: MAX_WHEEL_DEGREES },
] as const;

export function wheelToSteering(degrees: number) {
  if (!Number.isFinite(degrees)) return 0;
  return Math.max(-1, Math.min(1, degrees / MAX_WHEEL_DEGREES)) * CAR.maxSteering;
}

export function steeringToWheel(steering: number) {
  return Math.max(-1, Math.min(1, steering / CAR.maxSteering)) * MAX_WHEEL_DEGREES;
}

export function describeSteering(steering: number) {
  const degrees = Math.round(Math.abs(steeringToWheel(steering)));
  if (degrees < 1) return '方向已回正';
  const side = steering > 0 ? '左' : '右';
  const preset = STEERING_PRESETS.find(p => Math.abs(p.degrees - degrees) <= 1);
  return preset ? `${side}${preset.label} · ${degrees}°` : `向${side} ${degrees}°`;
}

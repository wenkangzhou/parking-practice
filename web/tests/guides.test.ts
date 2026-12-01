import { describe, expect, it } from 'vitest';
import { CAR, emptyInput, integrate, type Vehicle } from '../src/simulation';
import { MAX_WHEEL_DEGREES, describeSteering, steeringToWheel, wheelToSteering } from '../src/steering';
import { predictGuides, predictVehicle } from '../src/guides';

const vehicle = (gear: 'D' | 'R' = 'R', steering = 0): Vehicle => ({ x: 0, y: 0, heading: 0, speed: 0, steering, gear,modelId:'sedan' });

describe('方向盘快捷设置', () => {
  it('半圈、一圈和打满均为从回正算起的绝对位置', () => {
    expect(wheelToSteering(180)).toBeCloseTo(CAR.maxSteering / 3);
    expect(wheelToSteering(-360)).toBeCloseTo(-CAR.maxSteering * 2 / 3);
    expect(wheelToSteering(MAX_WHEEL_DEGREES)).toBe(CAR.maxSteering);
    expect(wheelToSteering(2000)).toBe(CAR.maxSteering);
    expect(steeringToWheel(wheelToSteering(-180))).toBeCloseTo(-180);
    expect(describeSteering(wheelToSteering(360))).toBe('左一圈 · 360°');
  });
});

describe('停车预测辅助线', () => {
  it('直线倒车从后保险杠开始，前进从前保险杠开始', () => {
    const reverse = predictGuides(vehicle());
    const forward = predictGuides(vehicle('D'));
    expect(reverse.samples[0].left.x).toBeCloseTo(-0.9);
    expect(reverse.samples.at(-1)!.left.x).toBeCloseTo(-5.9);
    expect(forward.samples[0].left.x).toBeCloseTo(3.6);
    expect(forward.samples.at(-1)!.left.x).toBeCloseTo(8.6);
    expect(reverse.markers.map(p => p.distance)).toEqual([0.5, 1, 2, 3, 4, 5]);
  });
  it('左右转向的轨迹互为镜像，双侧距离保持车宽', () => {
    const left = predictGuides(vehicle('R', CAR.maxSteering));
    const right = predictGuides(vehicle('R', -CAR.maxSteering));
    expect(left.samples.at(-1)!.vehicle.y).toBeGreaterThan(0);
    expect(left.samples.at(-1)!.vehicle.y).toBeCloseTo(-right.samples.at(-1)!.vehicle.y);
    for (const s of left.samples) expect(Math.hypot(s.left.x - s.right.x, s.left.y - s.right.y)).toBeCloseTo(CAR.width);
  });
  it('预测终点与实际固定转角行驶一致', () => {
    for (const gear of ['D', 'R'] as const) {
      const start = { ...vehicle(gear, wheelToSteering(360)), speed: (gear === 'D' ? 1 : -1) * CAR.maxSpeed };
      let actual = { ...start };
      for (let i = 0; i < 216; i++) actual = integrate(actual, { ...emptyInput(), drive: true }, 1 / 60);
      const predicted = predictVehicle(start, CAR.maxSpeed * 216 / 60);
      expect(actual.x).toBeCloseTo(predicted.x, 5);
      expect(actual.y).toBeCloseTo(predicted.y, 5);
      expect(actual.heading).toBeCloseTo(predicted.heading, 5);
    }
  });
  it('按整个车身检测预测碰撞，截断在障碍处且不修改车辆状态', () => {
    const start = vehicle();
    const snapshot = structuredClone(start);
    const guide = predictGuides(start, [{ id: 'behind', kind: 'car', x: -3.2, y: 0, length: 1, width: 2, heading: 0 }]);
    expect(guide.collision?.obstacleId).toBe('behind');
    expect(guide.collision!.distance).toBeCloseTo(1.8);
    expect(guide.samples.at(-1)!.distance).toBe(guide.collision!.distance);
    expect(start).toEqual(snapshot);
  });
});

import { describe, expect, it } from 'vitest';
import { CAR, carRect, emptyInput, integrate, intersects, type Obstacle, type Vehicle } from '../src/simulation';
import { MAX_WHEEL_DEGREES, describeSteering, steeringToWheel, wheelToSteering } from '../src/steering';
import { guideTarget, GUIDE_DISTANCES, predictGuides, predictVehicle } from '../src/guides';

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
  it('倒车轨迹从后轮开始，前进轨迹从前轮开始，最多预测 7 米', () => {
    const reverse = predictGuides(vehicle());
    const forward = predictGuides(vehicle('D'));
    expect(reverse.samples[0].left).toEqual({ x: 0, y: CAR.trackWidth / 2 });
    expect(reverse.samples.at(-1)!.left.x).toBeCloseTo(-7);
    expect(forward.samples[0].left).toEqual({ x: CAR.wheelbase, y: CAR.trackWidth / 2 });
    expect(forward.samples.at(-1)!.left.x).toBeCloseTo(CAR.wheelbase + 7);
  });
  it('左右转向的轨迹互为镜像，双侧距离保持轮距', () => {
    const left = predictGuides(vehicle('R', CAR.maxSteering));
    const right = predictGuides(vehicle('R', -CAR.maxSteering));
    expect(left.samples.at(-1)!.vehicle.y).toBeGreaterThan(0);
    expect(left.samples.at(-1)!.vehicle.y).toBeCloseTo(-right.samples.at(-1)!.vehicle.y);
    for (const s of left.samples) expect(Math.hypot(s.left.x - s.right.x, s.left.y - s.right.y)).toBeCloseTo(CAR.trackWidth);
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
  it.each(['D', 'R'] as const)('%s 挡三档虚线框按当前转角定位，轮迹仍延伸到 7 米', gear => {
    const start = vehicle(gear, wheelToSteering(-360));
    const guide = predictGuides(start);
    for (const distance of GUIDE_DISTANCES) {
      const target = guideTarget(guide, distance);
      expect(target?.distance).toBe(distance);
      expect(target?.vehicle).toEqual(predictVehicle(start, distance));
    }
    expect(guide.samples.at(-1)?.distance).toBe(7);
  });
  it('近距车框可停在障碍前，也可停在更近的所选位置', () => {
    const obstacle: Obstacle = { id: 'behind', kind: 'car', x: -2.15, y: 0, length: 1, width: 2, heading: 0 };
    const guide = predictGuides(vehicle(), [obstacle]);
    expect(guide.collision?.distance).toBeCloseTo(.75);
    expect(guideTarget(guide, .5)?.distance).toBe(.5);
    const target = guideTarget(guide, 1)!;
    expect(target.distance).toBeCloseTo(.70);
    expect(intersects(carRect(target.vehicle), obstacle)).toBe(false);
    expect(guideTarget(guide, 7)).toBe(target);
  });
  it('按整个车身检测预测碰撞，截断在碰撞前且不修改车辆状态', () => {
    const start = vehicle();
    const snapshot = structuredClone(start);
    const obstacle: Obstacle = { id: 'behind', kind: 'car', x: -3.2, y: 0, length: 1, width: 2, heading: 0 };
    const guide = predictGuides(start, [obstacle]);
    expect(guide.collision?.obstacleId).toBe('behind');
    expect(guide.collision!.distance).toBeCloseTo(1.8);
    expect(guide.samples.at(-1)!.distance).toBeCloseTo(1.75);
    expect(intersects(carRect(guide.samples.at(-1)!.vehicle), obstacle)).toBe(false);
    expect(intersects(carRect(guide.collision!.vehicle), obstacle)).toBe(true);
    expect(start).toEqual(snapshot);
  });
  it('起点已经碰撞时不画预测轮迹或虚线车框', () => {
    const guide = predictGuides(vehicle(), [{ id: 'contact', kind: 'car', x: -1, y: 0, length: 1, width: 2, heading: 0 }]);
    expect(guide.collision?.distance).toBe(0);
    expect(guide.samples).toHaveLength(0);
    expect(guideTarget(guide, .5)).toBeUndefined();
  });
});

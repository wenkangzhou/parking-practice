import { expect, it } from 'vitest';
import { predictVehicle } from '../src/guides';
import type { RouteStep } from '../src/parking-route';
import { routeFollowCue, routeStopOffset } from '../src/route-follow';
import type { Vehicle } from '../src/simulation';
import { wheelToSteering } from '../src/steering';

const start: Vehicle = { x: 0, y: 0, heading: 0, speed: 0, steering: 0, gear: 'R', modelId: 'suv' };
const step: RouteStep = { gear: 'R', wheelDegrees: 0, distance: 1, poses: [start, { ...start, x: -.5 }, { ...start, x: -1 }] };

it('先核对挡位和转向，再给出操作距离', () => {
  const curvedStart = { ...start, steering: wheelToSteering(-540) };
  const curved: RouteStep = { ...step, wheelDegrees: -540, poses: [curvedStart, predictVehicle(curvedStart, 1)] };
  expect(routeFollowCue({ ...start, gear: 'D' }, curved, false).message).toContain('这段要挂 R 挡');
  expect(routeFollowCue(start, curved, false).message).toContain('右打满');
  expect(routeFollowCue(curvedStart, curved, false)).toMatchObject({ kind: 'distance' });
});

it('停早时按两点之间的实际位置计算剩余距离', () => {
  expect(routeFollowCue({ ...start, x: -.92 }, step, false)).toEqual({ kind: 'distance', message: '还差约 8 cm，可以慢慢挪。' });
});

it('提前提示松踏板，并等待踏板松开且速度归零', () => {
  expect(routeFollowCue({ ...start, x: -.94, speed: -.222 }, step, true)).toMatchObject({ voice: 'release', message: '接近停点，松开踏板。' });
  const atStop = { ...start, x: -.98 };
  expect(routeFollowCue({ ...atStop, speed: -.01 }, step, false)).toEqual({ kind: 'warning', message: '到停点了，等车停稳。' });
  expect(routeFollowCue(atStop, step, true).kind).not.toBe('reached');
  expect(routeFollowCue(atStop, step, false).kind).toBe('reached');
});

it('车身角度不对、横向偏离和倒过头的情况不能切段', () => {
  expect(routeFollowCue({ ...start, x: -1, heading: 4 * Math.PI / 180 }, step, false).kind).toBe('warning');
  expect(routeFollowCue({ ...start, x: -1, y: .24 }, step, false)).toMatchObject({ voice: 'replan', message: '偏离本段路线，点「重算」。' });
  expect(routeFollowCue({ ...start, x: -1.08 }, step, false).message).toContain('已过停点约 8 cm');
});

it('极短的一段在起点不会被判定到位', () => {
  const short = { ...step, distance: .06, poses: [start, { ...start, x: -.06 }] };
  expect(routeFollowCue(start, short, false).kind).toBe('distance');
  expect(routeFollowCue({ ...start, x: -.046 }, short, false).kind).toBe('reached');
});

it('复盘按计划行驶方向区分停早和越点，并单独量出横偏和角度', () => {
  const heading = Math.PI / 2;
  const target = { ...start, heading };
  const offset = routeStopOffset({ ...target, x: .05, y: -.08, heading: heading + Math.PI / 60 }, target);
  expect(offset.along).toBeCloseTo(.08);
  expect(offset.lateral).toBeCloseTo(.05);
  expect(offset.angle * 180 / Math.PI).toBeCloseTo(3);
  expect(routeStopOffset({ ...target, y: .08 }, target).along).toBeCloseTo(-.08);
  expect(routeStopOffset({ ...target, y: .08 }, { ...target, gear: 'D' }).along).toBeCloseTo(.08);
});

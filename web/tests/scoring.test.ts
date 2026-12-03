import { describe,it,expect } from 'vitest';
import { assessParking } from '../src/simulation';
import { scenarioForVehicle,scenarios } from '../src/scenarios';

const target={x:0,y:0,length:7.5,width:2.8,heading:0};
const body={x:0,y:0,length:4.9,width:1.95,heading:0};
describe('停车评分',()=>{
  it('完全居中、摆正且无越线为 100 分，碰撞使同一位置无效',()=>{
    const result=assessParking(body,target,0);expect(result).toMatchObject({score:100,qualified:true,coverage:1,angleDegrees:0});
    expect(result.items.map(i=>i.points)).toEqual([40,25,25,10]);
    expect(assessParking(body,target,0,'collision')).toMatchObject({score:0,qualified:false,reason:'collision'});
  });
  it('半个车身在库外，按实际覆盖面积计算，未完整入位最高 59 分',()=>{
    const result=assessParking({...body,x:target.length/2},target,0);
    expect(result.coverage).toBeCloseTo(.5);expect(result.items[0].points).toBe(20);expect(result.qualified).toBe(false);expect(result.score).toBeLessThan(60);
    expect(assessParking({...body,x:20},target,0).coverage).toBe(0);
  });
  it('车头朝向相反不得高分；横向不居中扣位置分，每次越线扣 2 分且有下限',()=>{
    expect(assessParking({...body,heading:Math.PI},target,0).score).toBeLessThan(60);
    const offset=assessParking({...body,y:.2},target,0);expect(offset.score).toBeLessThan(100);expect(offset.items[2].points).toBeLessThan(25);
    expect(assessParking(body,target,2).score).toBe(96);expect(assessParking(body,target,20).score).toBe(90);
  });
  it('倒库与侧方使用相同的局部坐标评分，平移旋转不改变分数',()=>{
    const original=assessParking({...body,x:.3,y:.1},target,1);
    const transformed=assessParking({...body,x:5-.1,y:-3+.3,heading:Math.PI/2},{...target,x:5,y:-3,heading:Math.PI/2},1);
    expect(transformed.score).toBe(original.score);expect(transformed.coverage).toBeCloseTo(original.coverage);expect(transformed.lateralOffset).toBeCloseTo(.1);
  });
});
describe('有车 / 无车场地',()=>{
  it.each(['parallel-right','reverse-bay-right'] as const)('%s 切换邻车并保留净通道宽度、车位和起点，不污染基础配置',id=>{
    const before=JSON.stringify(scenarios[id]);
    const on=scenarioForVehicle(id,'suv',true),off=scenarioForVehicle(id,'suv',false);
    expect(on.obstacles.filter(o=>o.kind==='car')).toHaveLength(5);
    expect(off.obstacles.every(o=>o.kind!=='car')).toBe(true);
    expect(off.road!.width).toBe(on.road!.width);
    const top=off.obstacles.find(o=>o.id==='top')!;expect(top.y-.2).toBeCloseTo(off.road!.entryY+off.road!.width);
    expect(off.target).toEqual(on.target);expect(off.boundaries).toEqual(on.boundaries);expect(off.spawn).toEqual(on.spawn);
    expect(JSON.stringify(scenarios[id])).toBe(before);
  });
});

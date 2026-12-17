import { predictVehicle } from './guides';
import { carRect, corners, intersects, normalizeAngle, type ParkingSide, type Simulation, type Vehicle } from './simulation';
import { getVehicleSpec } from './vehicles';
import { assessCurbPractice, CURB_PRACTICE_GOAL } from './curb-clearance';

const radians = (degrees: number) => degrees * Math.PI / 180;
const centered = (vehicle: Vehicle) => Math.abs(vehicle.steering) <= radians(1);
type Cue = { step: 1 | 2 | 3 | 4 | null; title: string; detail: string; kind: 'neutral' | 'warning' | 'success' };
const cue = (step: Cue['step'], title: string, detail: string, kind: Cue['kind'] = 'neutral'): Cue => ({ step, title, detail, kind });

function turningCue(vehicle: Vehicle, side: ParkingSide, step: 1 | 2 | 3, title: string, detail: string): Cue {
  const direction = side === 'right' ? '右' : '左';
  const turn = side === 'right' ? -vehicle.steering : vehicle.steering;
  if (turn < getVehicleSpec(vehicle.modelId).maxSteering - radians(1)) {
    return cue(step, `停稳后向${direction}打满`, detail);
  }
  return cue(step, title, detail);
}

export function parkingCue(sim: Simulation): Cue {
  const { vehicle, scenario } = sim;
  const parallel = scenario.project === 'parallel';
  const entrySide = scenario.side;
  const counterSide = entrySide === 'right' ? 'left' : 'right';
  const entryTurn = entrySide === 'right' ? '右' : '左';
  const counterTurn = entrySide === 'right' ? '左' : '右';
  const mirror = entrySide === 'right' ? 1 : -1;
  const moving = Math.abs(vehicle.speed) > .02;
  const body = carRect(vehicle);

  if (sim.lines.size) return cue(null, '先停稳，检查压线位置', '看俯视图的红色边线，留出余量后再调整。', 'warning');

  // Use the same short trajectory whether or not the driver displays guide lines.
  const obstacleAhead = moving && [.05, .10, .15, .20].some(distance => {
    const next = carRect(predictVehicle(vehicle, distance));
    return scenario.obstacles.some(obstacle => intersects(next, obstacle));
  });
  if (obstacleAhead) return cue(null, '先刹车，当前路线将碰到障碍', '停稳后观察车角和障碍间距，再调整方向。', 'warning');

  if (sim.inside && sim.angleError <= radians(5)) {
    return moving
      ? cue(4, '已入位，松开踏板或刹车', '停稳后就可以提交本次停车。', 'success')
      : cue(4, '停稳了，点击“停车完毕”', '也可以先观察四周，再决定是否调整。', 'success');
  }
  if (vehicle.gear === 'D') return cue(null, '前进修正中', '留意车头，调整到合适位置后停稳，再换 R 挡。');

  const heading = mirror * normalizeAngle(vehicle.heading - scenario.spawn.heading);
  const rearOverhang = getVehicleSpec(vehicle.modelId).rearOverhang;
  const tail = { x: vehicle.x - rearOverhang * Math.cos(vehicle.heading), y: vehicle.y - rearOverhang * Math.sin(vehicle.heading) };
  const entry = scenario.boundaries.find(line => line.entry);
  const tailIn = entry && mirror * (tail.y - entry.y) <= 0 && Math.abs(tail.x - entry.x) <= entry.length / 2;
  if (heading < -radians(10) || heading > (parallel ? radians(65) : radians(96))) {
    return cue(null, '停稳，重新观察车身角度', '用俯视图找车位入口，留出空间后再调整。', 'warning');
  }

  if (parallel) {
    const halfway = (scenario.spawn.y + scenario.target.y) / 2;
    if (mirror * (vehicle.y - halfway) <= .05) {
      if (heading <= radians(5)) return cue(4, '回正并检查四角余量', '让整车进入车位，必要时停稳后前进微调。');
      return turningCue(vehicle, counterSide, 3, `保持${counterTurn}转，慢倒收车头`, '留意车头前方的空间，车身摆平就停。');
    }
    if (tailIn) return turningCue(vehicle, entrySide, 2, '车尾已入，观察车位角', `保持${entryTurn}转，后轴接近入口线时准备停稳。`);
    return turningCue(vehicle, entrySide, 1, `保持${entryTurn}转，让车尾先入位`, `慢慢倒车，观察车尾向${entryTurn}进入车位。`);
  }

  if (sim.angleError <= radians(2.5)) {
    if (!centered(vehicle)) return cue(3, '车身接近平行，停稳回正', '方向回正后，观察车身两侧余量。');
    const sideSpace = (scenario.target.width - body.width) / 2;
    if (Math.abs(vehicle.x - scenario.target.x) > sideSpace - .05) {
      return cue(3, '车身偏向一侧，先停稳调整', '观察左右库线，留出两侧余量后再直倒。', 'warning');
    }
    return cue(3, '保持回正，沿库线直倒', '车头进入库口后停稳，留意后方净空。');
  }
  if (tailIn) return turningCue(vehicle, entrySide, 2, '车尾已进库，观察两侧库角', `保持${entryTurn}转，车身接近平行时准备停稳。`);
  return turningCue(vehicle, entrySide, 1, `保持${entryTurn}转，倒向库口`, '观察车尾进库，同时留意车头外摆。');
}

const cm = (distance: number) => Math.abs(Math.round(distance * 100));

export function parkingSuggestions(sim: Simulation): string[] {
  const { result, collision, scenario } = sim;
  if (!result) return [];
  if (result.reason === 'collision') {
    const part = collision?.part ?? '车身';
    const obstacle = scenario.obstacles.find(item => item.id === collision?.obstacleId);
    const object = obstacle?.kind === 'car' ? '邻车' : '路沿或场地边界';
    const action = part === '车头' || part.includes('前') ? '转向前多留一点车头外摆空间。'
      : part === '车尾' || part.includes('后') ? '倒车时多看后方净空，靠近就先刹停。'
      : '调整前先停稳，把贴近障碍的一侧留宽一点。';
    return [`${part}碰到了${object}。${action}`];
  }
  if (scenario.curbExercise) {
    const curb = assessCurbPractice(carRect(sim.vehicle), scenario);
    if (curb.met) return [];
    if (!curb.inside) return ['先检查四个车角，让整车回到车位线内。'];
    if (curb.angle > CURB_PRACTICE_GOAL.maxAngle) return ['比较车头和车尾的余量，用短距离转向把车身摆平。'];
    if (Math.min(curb.front, curb.rear) < CURB_PRACTICE_GOAL.minGap) return ['有一端太贴边，先留出余量再回正。'];
    return ['用两段转向把车向路沿挪近一点，最后恢复平行。'];
  }

  const tips: string[] = [];
  const { left, right } = sim.clearances;
  const smallerSide = left <= right ? '左' : '右';
  const smallerSideMargin = Math.min(left, right);
  const parallel = scenario.project === 'parallel';
  if (result.coverage < .01) {
    tips.push('车身还未进入车位。下次先让车尾越过入口，再调整车头。');
  } else if (!result.inside) {
    const target = scenario.target;
    const localX = corners(carRect(sim.vehicle)).map(point =>
      (point.x - target.x) * Math.cos(target.heading) + (point.y - target.y) * Math.sin(target.heading));
    const front = target.length / 2 - Math.max(...localX);
    const rear = target.length / 2 + Math.min(...localX);
    if (!parallel && result.angleDegrees <= 30 && front < 0 && front <= Math.min(rear, smallerSideMargin)) {
      const next = result.angleDegrees <= 5 ? '留意后方净空，直倒到整车入位。' : '先把车身摆正，再留意后方净空倒入。';
      tips.push(`车头还有 ${cm(front)} cm 在库口外。${next}`);
    } else if (smallerSideMargin < 0 && smallerSideMargin <= Math.min(front, rear)) {
      tips.push(`车身超出车位${smallerSide}线 ${cm(smallerSideMargin)} cm。先留出调整空间，再让车身回到两线之间。`);
    } else {
      tips.push('车身有部分未入位，或贴到车位边缘。提交前用俯视图检查四角，给边线留一点余量。');
    }
  }

  if (result.angleDegrees > 5) {
    const target = parallel ? '与路沿平行，并朝向目标方向' : '与库线平行，车头朝向库口';
    tips.push(`车身方向偏差 ${result.angleDegrees.toFixed(1)}°。下次让车身${target}，再停稳提交。`);
  }
  if (result.inside && smallerSideMargin < .18 && Math.abs(left - right) > .12) {
    tips.push(`车位${smallerSide}侧只剩 ${cm(smallerSideMargin)} cm。下次入位时多留一点这侧的空间，让车身更居中。`);
  }
  if (sim.crossings) tips.push(`本次越线 ${sim.crossings} 次。下次转向时多看外侧车角，接近边线就先停稳。`);
  if (!tips.length && result.angleDegrees >= 2) {
    tips.push(`车身还偏 ${result.angleDegrees.toFixed(1)}°。下次停稳前，再对照车位边线把车身摆正。`);
  }
  if (!tips.length && result.items[2].points < 25) {
    tips.push('车身已入位。下一把停稳前，用俯视图比较车位前后和左右余量，再微调到中间。');
  }
  if (!tips.length) tips.push('这次入位、朝向和操作都很稳。下一把可以试试自由模式，练习自己判断回正时机。');
  return tips.slice(0, 2);
}

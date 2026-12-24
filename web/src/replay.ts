import type { CollisionContact, Vehicle } from './simulation';
import type { RouteStep } from './parking-route';

export type ReplayFrame = {
  time: number;
  vehicle: Vehicle;
  lines: ReadonlySet<string>;
  collision?: CollisionContact;
};

export type ReplayEvent = { time: number; kind: 'crossing' | 'collision' };
export type ReplayRouteStop = { time: number; routeNumber: number; stepNumber: number; target: Vehicle };

type Capture = ReplayFrame & { crossed?: readonly string[]; force?: boolean };
const sampleInterval = .1;

export class ParkingReplay {
  private frames: ReplayFrame[] = [];
  private events: ReplayEvent[] = [];
  private stops: ReplayRouteStop[] = [];
  private routeNumbers = new WeakMap<readonly RouteStep[], number>();
  private nextRouteNumber = 1;
  private interval = sampleInterval;

  get samples(): readonly ReplayFrame[] { return this.frames; }
  get marks(): readonly ReplayEvent[] { return this.events; }
  get routeStops(): readonly ReplayRouteStop[] { return this.stops; }
  get duration() { return this.frames.at(-1)?.time ?? 0; }

  reset() {
    this.frames = [];
    this.events = [];
    this.stops = [];
    this.routeNumbers = new WeakMap();
    this.nextRouteNumber = 1;
    this.interval = sampleInterval;
  }

  capture({time, vehicle, lines, collision, crossed, force}: Capture) {
    const prior = this.frames.at(-1);
    if (crossed?.length) this.events.push({time, kind:'crossing'});
    if (collision) this.events.push({time, kind:'collision'});
    const linesChanged = prior && (prior.lines.size !== lines.size || [...lines].some(id => !prior.lines.has(id)));
    if (!force && !collision && !crossed?.length && !linesChanged &&
      prior?.vehicle.gear === vehicle.gear && time - prior.time < this.interval - 1e-8) return;

    const frame = {time, vehicle:{...vehicle}, lines:new Set([...lines, ...(crossed ?? [])]), collision};
    if (prior?.time === time) this.frames[this.frames.length - 1] = frame;
    else this.frames.push(frame);
    if (this.frames.length > 18_000) this.thinSamples();
  }

  captureRouteStop(frame: ReplayFrame, route: readonly RouteStep[], stepIndex: number) {
    const target = route[stepIndex]?.poses.at(-1);
    if (!target) return;
    const routeNumber = this.routeNumbers.get(route) ?? this.nextRouteNumber++;
    this.routeNumbers.set(route, routeNumber);
    this.stops.push({ time: frame.time, routeNumber, stepNumber: stepIndex + 1, target: { ...target } });
    // An existing sample at the same time can include a line-crossing event.
    if (this.frames.at(-1)?.time !== frame.time) this.capture({ ...frame, force: true });
  }

  private thinSamples() {
    // Keep event snapshots and endpoints with progressively coarser sampling on long attempts.
    this.interval *= 2;
    const eventTimes = new Set([...this.events, ...this.stops].map(event => event.time));
    this.frames = this.frames.filter((frame, index) =>
      index % 2 === 0 || index === this.frames.length - 1 || eventTimes.has(frame.time));
  }

  at(time: number): ReplayFrame | undefined {
    const first = this.frames[0];
    const last = this.frames.at(-1);
    if (!first || !last) return undefined;
    if (time <= first.time) return first;
    if (time >= last.time) return last;

    let low = 0, high = this.frames.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.frames[middle].time <= time) low = middle;
      else high = middle;
    }
    const a = this.frames[low], b = this.frames[high];
    if (time === a.time) return a;
    const fraction = (time - a.time) / (b.time - a.time);
    const mix = (from: number, to: number) => from + (to - from) * fraction;
    const angularDifference = b.vehicle.heading - a.vehicle.heading;
    return {
      ...a, time,
      vehicle: {
        ...a.vehicle,
        x:mix(a.vehicle.x, b.vehicle.x),
        y:mix(a.vehicle.y, b.vehicle.y),
        speed:mix(a.vehicle.speed, b.vehicle.speed),
        steering:mix(a.vehicle.steering, b.vehicle.steering),
        heading:a.vehicle.heading + Math.atan2(Math.sin(angularDifference), Math.cos(angularDifference)) * fraction,
      },
    };
  }
}

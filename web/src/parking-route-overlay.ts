import { Vector3, type Camera } from 'three';
import { carRect, corners, type Point, type Vehicle } from './simulation';
import type { RouteStep } from './parking-route';

const colors = { D: '#86d6ff', R: '#a8f0ba' };
const svgNS = 'http://www.w3.org/2000/svg';

function projection(camera: Camera, width: number, height: number) {
  camera.updateMatrixWorld();
  const projected = new Vector3();
  return ({x, y}: Point) => {
    projected.set(x, .05, -y).project(camera);
    return [(projected.x + 1) * width / 2, (1 - projected.y) * height / 2];
  };
}

export class ParkingRouteOverlay {
  private layer = document.createElementNS(svgNS, 'svg');
  private paths = document.createElementNS(svgNS, 'g');
  private reference = document.createElementNS(svgNS, 'polygon');
  private referencePose?: Vehicle;
  private demo = document.createElementNS(svgNS, 'g');
  private demoBody = document.createElementNS(svgNS, 'polygon');
  private demoCabin = document.createElementNS(svgNS, 'polygon');
  private demoNose = document.createElementNS(svgNS, 'polygon');
  private demoPose?: Vehicle;
  private steps: readonly RouteStep[] = [];
  private selected = 0;

  constructor(container: HTMLElement) {
    this.layer.classList.add('parking-route-overlay');
    this.layer.setAttribute('aria-hidden', 'true');
    this.paths.setAttribute('fill', 'none');
    this.paths.setAttribute('stroke-linecap', 'round');
    this.paths.setAttribute('stroke-linejoin', 'round');
    this.reference.classList.add('replay-reference-stop', 'hidden');
    this.demo.classList.add('route-demo-car', 'hidden');
    this.demo.append(this.demoBody, this.demoCabin, this.demoNose);
    this.layer.append(this.paths, this.demo, this.reference);
    container.append(this.layer);
  }

  setRoute(steps: readonly RouteStep[], selected: number) {
    this.steps = steps;
    this.selected = selected;
  }

  get visible() { return this.steps.length > 0; }

  setReferenceStop(vehicle?: Vehicle) { this.referencePose = vehicle; }

  setDemo(vehicle: Vehicle | undefined, camera: Camera, width: number, height: number) {
    this.demoPose = vehicle;
    this.drawDemo(camera, width, height);
  }

  private drawDemo(camera: Camera, width: number, height: number) {
    const vehicle = this.demoPose;
    if (!vehicle || !this.visible || !width || !height) {
      this.demo.classList.add('hidden');
      return;
    }
    const body = carRect(vehicle);
    const c = Math.cos(body.heading), s = Math.sin(body.heading);
    const local = (forward: number, sideways: number): Point => ({
      x: body.x + body.length * forward * c - body.width * sideways * s,
      y: body.y + body.length * forward * s + body.width * sideways * c,
    });
    const project = projection(camera, width, height);
    const points = (positions: readonly Point[]) => positions.map(p => project(p).join(',')).join(' ');
    this.demo.setAttribute('color', colors[vehicle.gear]);
    this.demoBody.setAttribute('points', points(corners(body)));
    this.demoCabin.setAttribute('points', points([local(-.30, -.33), local(.12, -.32), local(.12, .32), local(-.30, .33)]));
    this.demoNose.setAttribute('points', points([local(.41, 0), local(.22, -.18), local(.22, .18)]));
    this.demo.classList.remove('hidden');
  }

  draw(camera: Camera, width: number, height: number) {
    this.reference.classList.toggle('hidden', !this.referencePose || !width || !height);
    if ((!this.visible && !this.referencePose) || !width || !height) {
      this.paths.replaceChildren();
      this.demo.classList.add('hidden');
      return;
    }
    this.layer.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const project = projection(camera, width, height);
    const points = (positions: readonly Point[]) => positions.map(p => project(p).join(',')).join(' ');
    if (this.referencePose) this.reference.setAttribute('points', points(corners(carRect(this.referencePose))));
    const lines: string[] = [];
    const stops: string[] = [];
    let currentLine = '', currentStop = '';
    this.steps.forEach((step, index) => {
      const end = carRect(step.poses.at(-1)!);
      const [x, y] = project(end);
      const color = colors[step.gear];
      const line = `<polyline points="${points(step.poses.map(carRect))}"`;
      if (index === this.selected) {
        currentLine = `${line} stroke="#172c27" stroke-width="8"/>${line} stroke="${color}" stroke-width="4"/>`;
        currentStop = `<polygon points="${points(corners(end))}" fill="${color}" fill-opacity=".12" stroke="${color}" stroke-width="2" stroke-dasharray="5 3"/><circle cx="${x}" cy="${y}" r="11" fill="#1b2b27" stroke="${color}" stroke-width="2"/><text x="${x}" y="${y}" fill="${color}">${index + 1}</text>`;
      } else {
        lines.push(`${line} stroke="#172c27" stroke-width="5" opacity=".8"/>${line} stroke="${color}" stroke-width="2.5" opacity=".86"/>`);
        stops.push(`<circle cx="${x}" cy="${y}" r="3" fill="#1b2b27" stroke="${color}" stroke-width="1.5"/>`);
      }
    });
    this.paths.innerHTML = `${lines.join('')}${currentLine}${stops.join('')}${currentStop}`;
    this.drawDemo(camera, width, height);
  }

  destroy() { this.layer.remove(); }
}

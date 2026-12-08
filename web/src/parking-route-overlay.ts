import { Vector3, type Camera } from 'three';
import { carRect, corners, type Point } from './simulation';
import type { RouteStep } from './parking-route';

const colors = { D: '#86d6ff', R: '#a8f0ba' };

export class ParkingRouteOverlay {
  private layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private steps: readonly RouteStep[] = [];
  private selected = 0;

  constructor(container: HTMLElement) {
    this.layer.classList.add('parking-route-overlay');
    this.layer.setAttribute('aria-hidden', 'true');
    container.append(this.layer);
  }

  setRoute(steps: readonly RouteStep[], selected: number) {
    this.steps = steps;
    this.selected = selected;
  }

  get visible() { return this.steps.length > 0; }

  draw(camera: Camera, width: number, height: number) {
    if (!this.visible || !width || !height) {
      this.layer.replaceChildren();
      return;
    }
    this.layer.setAttribute('viewBox', `0 0 ${width} ${height}`);
    camera.updateMatrixWorld();
    const project = ({x, y}: Point) => {
      const p = new Vector3(x, .05, -y).project(camera);
      return [(p.x + 1) * width / 2, (1 - p.y) * height / 2];
    };
    const points = (positions: readonly Point[]) => positions.map(p => project(p).join(',')).join(' ');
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
    this.layer.innerHTML = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${lines.join('')}${currentLine}${stops.join('')}${currentStop}</g>`;
  }

  destroy() { this.layer.remove(); }
}

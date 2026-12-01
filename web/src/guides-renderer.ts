import * as THREE from 'three';
import { carRect, corners, type Obstacle, type Point, type Vehicle } from './simulation';
import { GUIDE_MARKERS, predictGuides, type GuidePrediction, type GuideSample } from './guides';

const colors = {
  path: new THREE.Color('#ffd868'),
  red: new THREE.Color('#ff7866'),
  green: new THREE.Color('#a2e49b'),
  white: new THREE.Color('#9db4b5'),
  ghost: new THREE.Color('#83d4d5'),
};
const markerColor = (distance: number) => distance <= .5 ? colors.red : distance <= 1 ? colors.path : colors.green;

export class ParkingGuides {
  readonly group = new THREE.Group();
  prediction?: GuidePrediction;
  private strokes = new THREE.BufferGeometry();
  private fill = new THREE.BufferGeometry();
  private positions = new Float32Array(4096 * 3);
  private tint = new Float32Array(4096 * 3);
  private fillPositions = new Float32Array(2048 * 3);
  private cursor = 0;
  private fillCursor = 0;
  private signature = '';
  private priorObstacles?: readonly Obstacle[];
  private labels: HTMLDivElement;
  private tags: HTMLSpanElement[];
  private active = false;
  private lineWidth = .045;

  constructor(container: HTMLElement) {
    this.strokes.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.strokes.setAttribute('color', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    this.fill.setAttribute('position', new THREE.BufferAttribute(this.fillPositions, 3).setUsage(THREE.DynamicDrawUsage));
    const rails = new THREE.Mesh(this.strokes, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: .95, depthWrite: false }));
    const corridor = new THREE.Mesh(this.fill, new THREE.MeshBasicMaterial({ color: '#ffd868', side: THREE.DoubleSide, transparent: true, opacity: .07, depthWrite: false }));
    rails.frustumCulled = corridor.frustumCulled = false;
    this.group.add(corridor, rails);
    this.labels = document.createElement('div');
    this.labels.className = 'guide-distance-labels hidden';
    this.labels.setAttribute('aria-label', '预测行驶距离刻度');
    this.tags = GUIDE_MARKERS.map(distance => {
      const tag = document.createElement('span');
      tag.className = `guide-distance ${distance <= .5 ? 'near' : distance <= 1 ? 'middle' : 'far'}`;
      tag.textContent = `${distance} m`;
      tag.dataset.distance = String(distance);
      this.labels.append(tag);
      return tag;
    });
    container.append(this.labels);
    this.show(false);
  }

  reset() { this.signature = ''; this.prediction = undefined; this.show(false); }
  show(active: boolean) {
    this.active = active;
    this.group.visible = active;
    this.labels.classList.toggle('hidden', !active);
  }

  update(vehicle: Vehicle, obstacles: readonly Obstacle[], camera: THREE.Camera, width: number, height: number) {
    if (!this.active) return;
    camera.updateMatrixWorld();
    const unitsPerPixel = camera instanceof THREE.OrthographicCamera
      ? (camera.right - camera.left) / width
      : camera instanceof THREE.PerspectiveCamera
        ? 2 * camera.position.distanceTo(new THREE.Vector3(vehicle.x, 0, -vehicle.y)) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / height
        : .03;
    this.lineWidth = Math.max(.045, Math.min(.18, unitsPerPixel * 1.8));
    const signature = [vehicle.x, vehicle.y, vehicle.heading, vehicle.steering, vehicle.gear, vehicle.modelId, this.lineWidth.toFixed(3)].join('|');
    if (signature !== this.signature || obstacles !== this.priorObstacles) {
      this.signature = signature; this.priorObstacles = obstacles;
      this.prediction = predictGuides(vehicle, obstacles);
      this.build(vehicle, this.prediction);
    }
    camera.updateMatrixWorld();
    const occupied:{x:number;y:number;halfWidth:number;halfHeight:number}[]=[];
    for (let i = 0; i < this.tags.length; i++) {
      const tag = this.tags[i], marker = this.prediction!.markers.find(p => p.distance === Number(tag.dataset.distance));
      if (!marker) { tag.hidden = true; continue; }
      const side = i % 2 === 0 ? 1 : -1;
      const edge = side === 1 ? marker.left : marker.right;
      const point = new THREE.Vector3(edge.x - Math.sin(marker.vehicle.heading) * .4 * side, .065, -edge.y - Math.cos(marker.vehicle.heading) * .4 * side).project(camera);
      const x = (point.x + 1) / 2 * width, y = (1 - point.y) / 2 * height;
      tag.hidden = point.z < -1 || point.z > 1 || x < 20 || x > width - 20 || y < 10 || y > height - 12;
      tag.style.left = `${x}px`; tag.style.top = `${y}px`;
      if(!tag.hidden){
        const bounds={x,y,halfWidth:tag.offsetWidth/2+3,halfHeight:tag.offsetHeight/2+2};
        // Keep nearer labels first; every distance line still remains visible.
        tag.hidden=occupied.some(b=>Math.abs(b.x-x)<b.halfWidth+bounds.halfWidth&&Math.abs(b.y-y)<b.halfHeight+bounds.halfHeight);
        if(!tag.hidden)occupied.push(bounds);
      }
    }
  }

  private vertex(point: Point, color: THREE.Color, height = .055) {
    this.positions.set([point.x, height, -point.y], this.cursor);
    this.tint.set([color.r, color.g, color.b], this.cursor);
    this.cursor += 3;
  }
  private stroke(a: Point, b: Point, color: THREE.Color, width = this.lineWidth) {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 1e-8) return;
    const nx = -dy / length * width / 2, ny = dx / length * width / 2;
    const a1 = { x: a.x + nx, y: a.y + ny }, a2 = { x: a.x - nx, y: a.y - ny };
    const b1 = { x: b.x + nx, y: b.y + ny }, b2 = { x: b.x - nx, y: b.y - ny };
    for (const p of [a1, a2, b1, b1, a2, b2]) this.vertex(p, color);
  }
  private outline(vehicle: Vehicle, color: THREE.Color, margin = 0) {
    const body = carRect(vehicle), points = corners({ ...body, length: body.length + margin, width: body.width + margin });
    for (let i = 0; i < 4; i++) this.stroke(points[i], points[(i + 1) % 4], color, this.lineWidth * .65);
  }
  private corridor(a: GuideSample, b: GuideSample) {
    for (const p of [a.left, a.right, b.left, b.left, a.right, b.right]) {
      this.fillPositions.set([p.x, .032, -p.y], this.fillCursor);
      this.fillCursor += 3;
    }
  }
  private build(vehicle: Vehicle, prediction: GuidePrediction) {
    this.cursor = this.fillCursor = 0;
    const baseline = predictGuides({ ...vehicle, steering: 0 }).samples;
    // Dashed white rails show where the car would go after centering the wheel.
    for (let i = 1; i < baseline.length; i++) if (Math.floor(i / 4) % 2 === 0) {
      this.stroke(baseline[i - 1].left, baseline[i].left, colors.white, this.lineWidth * .65);
      this.stroke(baseline[i - 1].right, baseline[i].right, colors.white, this.lineWidth * .65);
    }
    const samples = prediction.samples;
    for (let i = 1; i < samples.length; i++) {
      const color = prediction.collision && i >= samples.length - 5 ? colors.red : colors.path;
      this.stroke(samples[i - 1].left, samples[i].left, color);
      this.stroke(samples[i - 1].right, samples[i].right, color);
      this.corridor(samples[i - 1], samples[i]);
    }
    for (const marker of prediction.markers) this.stroke(marker.left, marker.right, markerColor(marker.distance), this.lineWidth * 1.3);
    this.outline(vehicle, colors.white, .22);
    const end = samples.at(-1)!;
    this.outline(end.vehicle, prediction.collision ? colors.red : colors.ghost);
    if (prediction.collision) this.stroke(end.left, end.right, colors.red, this.lineWidth * 1.6);
    this.strokes.setDrawRange(0, this.cursor / 3);
    this.fill.setDrawRange(0, this.fillCursor / 3);
    this.strokes.attributes.position.needsUpdate = true;
    this.strokes.attributes.color.needsUpdate = true;
    this.fill.attributes.position.needsUpdate = true;
  }

  destroy() {
    this.group.children.forEach(node => {
      const mesh = node as THREE.Mesh;
      mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose();
    });
    this.group.clear(); this.labels.remove();
  }
}

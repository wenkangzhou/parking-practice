import * as THREE from 'three';
import { carRect, corners, type Obstacle, type Point, type Vehicle } from './simulation';
import { GUIDE_DISTANCE, guideTarget, predictGuides, type GuideDistance, type GuidePrediction } from './guides';

const guideColor = '#ffe687';
const outlineOverlay = { side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true };

export class ParkingGuides {
  private positions = new Float32Array(4096 * 3);
  private strokes = new THREE.BufferGeometry();
  readonly mesh = new THREE.Mesh(this.strokes, [
    new THREE.MeshBasicMaterial({ color: guideColor, side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial({ ...outlineOverlay, color: '#283020' }),
    new THREE.MeshBasicMaterial({ ...outlineOverlay, color: guideColor }),
  ]);
  prediction?: GuidePrediction;
  private cursor = 0;
  private signature = '';
  private priorObstacles?: readonly Obstacle[];
  private lineWidth = .055;

  constructor() {
    this.strokes.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.strokes.setDrawRange(0, 0);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.show(false);
  }

  reset() { this.signature = ''; this.prediction = undefined; this.show(false); }
  show(active: boolean) { this.mesh.visible = active; }

  update(vehicle: Vehicle, obstacles: readonly Obstacle[], camera: THREE.Camera, width: number, height: number, distance: GuideDistance) {
    if (!this.mesh.visible || !width || !height) return;
    const unitsPerPixel = camera instanceof THREE.OrthographicCamera
      ? (camera.right - camera.left) / width
      : camera instanceof THREE.PerspectiveCamera
        ? 2 * camera.position.distanceTo(new THREE.Vector3(vehicle.x, 0, -vehicle.y)) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / height
        : .03;
    this.lineWidth = Math.max(.055, Math.min(.24, unitsPerPixel * 2.2));
    const signature = [vehicle.x, vehicle.y, vehicle.heading, vehicle.steering, vehicle.gear, vehicle.modelId, this.lineWidth.toFixed(3), distance].join('|');
    if (signature === this.signature && obstacles === this.priorObstacles) return;
    this.signature = signature;
    this.priorObstacles = obstacles;
    this.prediction = predictGuides(vehicle, obstacles);
    this.build(this.prediction, distance);
  }

  private stroke(a: Point, b: Point, width = this.lineWidth) {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length < 1e-8) return;
    const nx = -dy / length * width / 2, ny = dx / length * width / 2;
    const a1 = { x: a.x + nx, y: a.y + ny }, a2 = { x: a.x - nx, y: a.y - ny };
    const b1 = { x: b.x + nx, y: b.y + ny }, b2 = { x: b.x - nx, y: b.y - ny };
    for (const p of [a1, a2, b1, b1, a2, b2]) {
      this.positions.set([p.x, .055, -p.y], this.cursor);
      this.cursor += 3;
    }
  }

  private dashedSide(a: Point, b: Point, width: number) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const intervals = Math.ceil(Math.hypot(dx, dy) / .58);
    for (let i = 0; i <= intervals; i++) {
      // Keep a dash on each corner so the predicted body outline reads as one shape.
      const start = Math.max(0, i - .32) / intervals;
      const end = Math.min(intervals, i + .32) / intervals;
      this.stroke({ x: a.x + dx * start, y: a.y + dy * start }, { x: a.x + dx * end, y: a.y + dy * end }, width);
    }
  }

  private outline(vehicle: Vehicle, width: number, materialIndex: number) {
    const start = this.cursor / 3;
    const points = corners(carRect(vehicle));
    for (let i = 0; i < points.length; i++) this.dashedSide(points[i], points[(i + 1) % points.length], width);
    this.strokes.addGroup(start, this.cursor / 3 - start, materialIndex);
  }

  private build(prediction: GuidePrediction, distance: GuideDistance) {
    const { samples } = prediction;
    this.cursor = 0;
    this.strokes.clearGroups();
    for (let i = 1; i < samples.length; i++) {
      this.stroke(samples[i - 1].left, samples[i].left);
      this.stroke(samples[i - 1].right, samples[i].right);
    }
    this.strokes.addGroup(0, this.cursor / 3, 0);
    const target = guideTarget(prediction, distance);
    if (target) {
      const near = distance < GUIDE_DISTANCE;
      // A near forecast overlaps the current car. Draw the dashes above it with a dark edge.
      if (near) this.outline(target.vehicle, this.lineWidth * 1.85, 1);
      this.outline(target.vehicle, this.lineWidth, near ? 2 : 0);
    }
    this.strokes.setDrawRange(0, this.cursor / 3);
    this.strokes.attributes.position.needsUpdate = true;
  }

  destroy() {
    this.mesh.removeFromParent();
    this.strokes.dispose();
    this.mesh.material.forEach(material => material.dispose());
  }
}

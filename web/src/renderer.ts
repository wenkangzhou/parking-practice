import * as THREE from 'three';
import { CAR, carRect, corners, type Rect, type Scenario, type Simulation, type Vehicle } from './simulation';
import { ParkingGuides } from './guides-renderer';
import { GUIDE_DISTANCE, type GuideDistance } from './guides';
import { CollisionMarker } from './collision-marker';
import { ParkingRouteOverlay } from './parking-route-overlay';
import type { RouteStep } from './parking-route';
import type { ReplayFrame } from './replay';
import { DEFAULT_VEHICLE, VEHICLE_MODELS, getVehicleSpec, type VehicleModelId, type VehicleSpec } from './vehicles';

export type ViewMode='top'|'outside';
type RenderState=Pick<Simulation,'inside'|'angleError'|'collision'|'collisionVisible'>&{lines:ReadonlySet<string>};
const asphalt=()=>{
  const c=document.createElement('canvas');c.width=128;c.height=128;
  const ctx=c.getContext('2d')!;ctx.fillStyle='#505d58';ctx.fillRect(0,0,128,128);
  for(let i=0;i<3400;i++){const n=Math.random()*30;ctx.fillStyle=`rgba(${170+n},${180+n},${172+n},${Math.random()*.11})`;ctx.fillRect(Math.random()*128,Math.random()*128,1,1);}
  const texture=new THREE.CanvasTexture(c);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(14,10);texture.colorSpace=THREE.SRGBColorSpace;return texture;
};
function roundedShape(l:number,w:number,r:number) {
  const s=new THREE.Shape(),x=-l/2,y=-w/2;
  s.moveTo(x+r,y);s.lineTo(x+l-r,y);s.quadraticCurveTo(x+l,y,x+l,y+r);s.lineTo(x+l,y+w-r);s.quadraticCurveTo(x+l,y+w,x+l-r,y+w);s.lineTo(x+r,y+w);s.quadraticCurveTo(x,y+w,x,y+w-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;
}
function box(l:number,h:number,w:number,color:THREE.ColorRepresentation,x=0,y=0,z=0) {
  const m=new THREE.Mesh(new THREE.BoxGeometry(l,h,w),new THREE.MeshStandardMaterial({color,roughness:.8}));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m;
}
function vehicleModel(color:string,main=false,spec:VehicleSpec=VEHICLE_MODELS.sedan) {
  const group=new THREE.Group();
  const body=new THREE.Mesh(new THREE.ExtrudeGeometry(roundedShape(4.4,1.7,.3),{depth:.47,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.045,bevelThickness:.045}),new THREE.MeshStandardMaterial({color,roughness:.48,metalness:.12}));
  body.rotation.x=-Math.PI/2;body.position.y=.35;body.castShadow=true;body.receiveShadow=true;group.add(body);
  group.add(box(3.95,.12,1.68,'#2d3633',0,.29,0));
  const cabin=new THREE.Mesh(new THREE.ExtrudeGeometry(roundedShape(2.25,1.46,.24),{depth:.48,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.05,bevelThickness:.1}),new THREE.MeshStandardMaterial({color:'#253e3d',roughness:.22,metalness:.18}));
  cabin.rotation.x=-Math.PI/2;cabin.position.set(-.2,.83,0);cabin.castShadow=true;if(spec.id==='suv')cabin.scale.x=1.18;group.add(cabin);
  group.add(box(spec.id==='suv'?1.9:1.35,.06,1.36,color,-.24,1.4,0));
  if(spec.id==='suv')for(const z of [-.6,.6])group.add(box(1.75,.045,.045,'#b8c7ac',-.24,1.47,z));
  group.add(box(.055,.53,1.52,color,-.36,1.08,0));
  for(const z of [-.6,.6]){group.add(box(.06,.16,.36,'#fff0c2',2.22,.6,z));group.add(box(.06,.13,.34,'#f16a58',-2.22,.61,z));}
  group.add(box(.06,.09,.48,'#313e39',-2.25,.4,0));
  for(const z of [-.96,.96]) group.add(box(.25,.13,.16,color,.66,.88,z));
  const frontWheels:THREE.Group[]=[];
  const halfTrack=spec.trackWidth / 2 / (spec.width/CAR.width);
  for(const axle of [0,spec.wheelbase])for(const z of [-halfTrack,halfTrack]){
    const pivot=new THREE.Group();pivot.position.set((axle-spec.centerOffset)/(spec.length/CAR.length),.32,z);
    const tire=new THREE.Mesh(new THREE.CylinderGeometry(.32,.32,.18,16),new THREE.MeshStandardMaterial({color:'#1b2523',roughness:1}));tire.rotation.x=Math.PI/2;tire.castShadow=true;pivot.add(tire);
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.19,12),new THREE.MeshStandardMaterial({color:'#bac3b8',metalness:.4,roughness:.5}));hub.rotation.x=Math.PI/2;pivot.add(hub);group.add(pivot);
    if(axle>0)frontWheels.push(pivot);
  }
  if(main){
    const shape=new THREE.Shape();shape.moveTo(.23,0);shape.lineTo(-.14,.19);shape.lineTo(-.14,-.19);shape.closePath();
    const arrow=new THREE.Mesh(new THREE.ShapeGeometry(shape),new THREE.MeshBasicMaterial({color:'#34482e',side:THREE.DoubleSide}));arrow.rotation.x=-Math.PI/2;arrow.position.set(1.58,.88,0);group.add(arrow);
  }
  group.scale.set(spec.length/CAR.length,spec.height/VEHICLE_MODELS.sedan.height,spec.width/CAR.width);
  return {group,frontWheels};
}
export class ParkingRenderer {
  private renderer:THREE.WebGLRenderer;
  private scene=new THREE.Scene();
  private world=new THREE.Group();
  private top=new THREE.OrthographicCamera(-10,10,10,-10,.1,100);
  private outside=new THREE.PerspectiveCamera(36,1,.1,150);
  private activeCar:ReturnType<typeof vehicleModel>;
  private targetMesh!:THREE.Mesh;
  private boundaryMeshes=new Map<string,THREE.Mesh>();
  private obstacleMeshes=new Map<string,THREE.Object3D>();
  private resizeObserver:ResizeObserver;
  private scenario!:Scenario;
  private mode:ViewMode='top';
  private alive=true;
  private dirty=true;
  private lastSignature='';
  private proximityOutline?:THREE.LineLoop;
  private replayTrail?:THREE.Line<THREE.BufferGeometry,THREE.LineBasicMaterial>;
  private proximityId='';
  private guides:ParkingGuides;
  private collisionMarker:CollisionMarker;
  private routeOverlay:ParkingRouteOverlay;
  private reviewing=false;
  private guidesEnabled=true;
  private guideDistance: GuideDistance = GUIDE_DISTANCE;
  constructor(private container:HTMLElement,private onLost:()=>void) {
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.setClearColor('#34443d');
    this.renderer.domElement.setAttribute('aria-label','3D 停车练习场景');this.renderer.domElement.setAttribute('role','img');
    this.renderer.domElement.addEventListener('webglcontextlost',this.contextLost);
    container.append(this.renderer.domElement);
    this.scene.background=new THREE.Color('#34443d');
    this.scene.add(new THREE.HemisphereLight('#f4f5df','#4b6453',2.5));
    const light=new THREE.DirectionalLight('#fff6dd',3);light.position.set(-7,17,10);light.castShadow=true;
    light.shadow.mapSize.set(1024,1024);Object.assign(light.shadow.camera,{left:-21,right:21,top:21,bottom:-21,near:.1,far:65});light.shadow.bias=-.0005;light.shadow.normalBias=.03;this.scene.add(light);
    this.scene.add(this.world);this.activeCar=vehicleModel('#d8eb93',true);
    this.guides=new ParkingGuides();this.scene.add(this.guides.mesh);
    this.routeOverlay=new ParkingRouteOverlay(container);
    this.collisionMarker=new CollisionMarker(container);this.scene.add(this.collisionMarker.group);
    this.top.up.set(0,0,-1);
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);
  }
  private contextLost=(event:Event)=>{event.preventDefault();this.alive=false;this.onLost();};
  private clearWorld() {
    const textures=new Set<THREE.Texture>(),materials=new Set<THREE.Material>(),geometries=new Set<THREE.BufferGeometry>();
    this.world.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Line){geometries.add(o.geometry);const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>{materials.add(m);const map=(m as THREE.MeshStandardMaterial).map;if(map)textures.add(map);});}});
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());this.world.clear();this.boundaryMeshes.clear();this.obstacleMeshes.clear();
    this.proximityOutline=undefined;this.proximityId='';this.replayTrail=undefined;
  }
  setScenario(s:Scenario,modelId:VehicleModelId=DEFAULT_VEHICLE) {
    this.clearWorld();this.scenario=s;this.guides.reset();this.collisionMarker.reset();
    const spec=getVehicleSpec(modelId);
    const v=s.view,cx=(v.minX+v.maxX)/2,cy=(v.minY+v.maxY)/2;
    const ground=new THREE.Mesh(new THREE.PlaneGeometry(v.maxX-v.minX+12,v.maxY-v.minY+12),new THREE.MeshStandardMaterial({map:asphalt(),roughness:1}));
    ground.rotation.x=-Math.PI/2;ground.position.set(cx,-.015,-cy);ground.receiveShadow=true;this.world.add(ground);
    this.targetMesh=new THREE.Mesh(new THREE.PlaneGeometry(s.target.length,s.target.width),new THREE.MeshBasicMaterial({color:'#d1ed89',transparent:true,opacity:.18,depthWrite:false}));
    const targetGroup=new THREE.Group();targetGroup.position.set(s.target.x,.012,-s.target.y);targetGroup.rotation.y=s.target.heading;this.targetMesh.rotation.x=-Math.PI/2;targetGroup.add(this.targetMesh);this.world.add(targetGroup);
    for(const b of s.boundaries){
      if(b.entry){
        const count=Math.floor(b.length/.5),c=Math.cos(b.heading),sin=Math.sin(b.heading);
        for(let i=0;i<count;i++){const d=-b.length/2+(i+.5)*b.length/count;const dash=this.mark({...b,x:b.x+d*c,y:b.y+d*sin,length:.23,width:.065},'#e1edc0');this.world.add(dash);}
      } else {const mesh=this.mark(b,'#e8edda');this.world.add(mesh);this.boundaryMeshes.set(b.id,mesh);}
    }
    for(const o of s.obstacles){
      let mesh:THREE.Object3D;
      if(o.kind==='car'){mesh=vehicleModel(o.color||'#8a9991').group;mesh.position.set(o.x,0,-o.y);mesh.rotation.y=o.heading;}
      else {mesh=box(o.length,o.height||.22,o.width,'#aeb9a7',o.x,(o.height||.22)/2,-o.y);mesh.rotation.y=o.heading;}
      this.world.add(mesh);this.obstacleMeshes.set(o.id,mesh);
    }
    const mirror=s.side==='left'?-1:1;
    const laneEdge=s.road ? s.road.entryY+mirror*s.road.width : mirror*6.3;
    if(s.project==='reverse-bay') {
      for(const x of [-7,-4.9,4.9,7.3]) this.world.add(this.mark({x,y:s.target.y,length:s.target.length,width:.05,heading:s.target.heading},'#b4bfae'));
      for(let x=-7;x<10;x+=2.2) this.world.add(this.mark({x,y:laneEdge,length:1.1,width:.06,heading:0},'#b4bfae'));
    } else {
      for(let x=-10;x<12;x+=2.2) this.world.add(this.mark({x,y:laneEdge,length:1.1,width:.06,heading:0},'#b4bfae'));
      for(const x of [-8.65,-3.95,3.95,8.65])this.world.add(this.mark({x,y:0,length:2.7,width:.05,heading:Math.PI/2},'#bcc4b4'));
    }
    const labelCanvas=document.createElement('canvas');labelCanvas.width=256;labelCanvas.height=128;
    const ctx=labelCanvas.getContext('2d')!;ctx.textAlign='center';ctx.fillStyle='#ecf4d2';ctx.font='600 56px sans-serif';ctx.fillText('P',128,62);ctx.font='22px sans-serif';ctx.fillText('目标车位',128,101);
    const texture=new THREE.CanvasTexture(labelCanvas);texture.colorSpace=THREE.SRGBColorSpace;
    const label=new THREE.Mesh(new THREE.PlaneGeometry(2.5,1.25),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));label.rotation.x=-Math.PI/2;label.position.set(s.target.x,.027,-s.target.y);this.world.add(label);
    // Planters sit outside the driving area and never change the collision geometry.
    for(const x of [v.minX+1,v.maxX-1]){
      const y=s.side==='left'?v.maxY+.3:v.minY-.3;this.world.add(box(1.5,.35,.7,'#778473',x,.175,-y));
      const shrub=new THREE.Mesh(new THREE.IcosahedronGeometry(.56,1),new THREE.MeshStandardMaterial({color:'#779469',roughness:1}));shrub.scale.set(1.2,.6,.65);shrub.position.set(x,.62,-y);shrub.castShadow=true;this.world.add(shrub);
    }
    const start=this.mark({x:s.spawn.x+spec.centerOffset*Math.cos(s.spawn.heading),y:s.spawn.y+spec.centerOffset*Math.sin(s.spawn.heading),length:spec.length+.6,width:spec.width+.45,heading:s.spawn.heading},'#dce7ba');
    (start.material as THREE.MeshStandardMaterial).transparent=true;(start.material as THREE.MeshStandardMaterial).opacity=.07;start.position.y=.009;this.world.add(start);
    this.activeCar=vehicleModel('#d8eb93',true,spec);this.world.add(this.activeCar.group);this.resize();
  }
  private mark(r:Rect,color:string) { const mesh=box(r.length,.012,r.width,color,r.x,.014,-r.y);mesh.castShadow=false;mesh.rotation.y=r.heading;return mesh; }
  setView(mode:ViewMode) {this.mode=mode;this.resize();}
  get view(){return this.mode;}
  setGuides(enabled:boolean){this.guidesEnabled=enabled;this.dirty=true;}
  setGuideDistance(distance: GuideDistance) { this.guideDistance = distance; this.dirty = true; }
  setParkingRoute(steps:readonly RouteStep[],selected:number){this.routeOverlay.setRoute(steps,selected);this.dirty=true;}
  setReplayStop(vehicle?: Vehicle) { this.routeOverlay.setReferenceStop(vehicle); this.dirty = true; }
  setRouteDemo(vehicle?: Vehicle) {
    const camera = this.mode === 'top' ? this.top : this.outside;
    this.routeOverlay.setDemo(vehicle, camera, this.container.clientWidth, this.container.clientHeight);
  }
  setReview(enabled:boolean){this.reviewing=enabled;this.dirty=true;}
  setReplayTrail(frames:readonly ReplayFrame[]){
    if(this.replayTrail){
      this.replayTrail.removeFromParent();
      this.replayTrail.geometry.dispose();
      this.replayTrail.material.dispose();
      this.replayTrail=undefined;
    }
    if(frames.length>1){
      const points=frames.map(({vehicle})=>{
        const body=carRect(vehicle);
        return new THREE.Vector3(body.x,.045,-body.y);
      });
      this.replayTrail=new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({color:'#a8e0d7',transparent:true,opacity:.88}),
      );
      this.world.add(this.replayTrail);
    }
    this.dirty=true;
  }
  get guidePrediction(){return this.guides.prediction;}
  highlightObstacle(id:string) {
    if(id===this.proximityId)return;
    this.proximityId=id;this.dirty=true;
    if(this.proximityOutline){this.world.remove(this.proximityOutline);this.proximityOutline.geometry.dispose();(this.proximityOutline.material as THREE.Material).dispose();this.proximityOutline=undefined;}
    const obstacle=this.scenario?.obstacles.find(o=>o.id===id);if(!obstacle)return;
    const points=corners({...obstacle,length:obstacle.length+.10,width:obstacle.width+.10}).map(p=>new THREE.Vector3(p.x,.038,-p.y));
    this.proximityOutline=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#ffd08c'}));this.world.add(this.proximityOutline);
  }
  resize() {
    this.dirty=true;
    if(!this.scenario||!this.alive)return;
    const w=this.container.clientWidth,h=this.container.clientHeight;if(!w||!h)return;
    this.renderer.setSize(w,h,false);
    const v=this.scenario.view,cx=(v.minX+v.maxX)/2,cy=(v.minY+v.maxY)/2,aspect=w/h;
    const width=v.maxX-v.minX,height=v.maxY-v.minY;
    const halfH=Math.max(height/2,width/2/aspect)*1.05;
    this.top.left=-halfH*aspect;this.top.right=halfH*aspect;this.top.top=halfH;this.top.bottom=-halfH;this.top.position.set(cx,35,-cy);this.top.lookAt(cx,0,-cy);this.top.updateProjectionMatrix();
    this.outside.aspect=aspect;
    const distance=Math.max(width/(2*Math.tan(THREE.MathUtils.degToRad(18))*aspect),height/(2*Math.tan(THREE.MathUtils.degToRad(18))))*1.28;
    this.outside.position.set(cx+distance*.20,distance*.88,-cy+distance*.58);this.outside.lookAt(cx,0,-cy);this.outside.updateProjectionMatrix();
  }
  render(vehicle:Vehicle,state?:RenderState) {
    if(!this.alive||!this.scenario)return;
    const signature=[vehicle.modelId,vehicle.x,vehicle.y,vehicle.heading,vehicle.steering,vehicle.gear,!!state,this.guidesEnabled,this.reviewing,state?.collisionVisible,state?.collision?.obstacleId,state?.inside?1:0,...(state?.lines||[])].join('|');
    if(!this.dirty&&signature===this.lastSignature)return;
    const redrawOverlay=this.dirty;
    this.dirty=false;this.lastSignature=signature;
    const body=carRect(vehicle);this.activeCar.group.position.set(body.x,0,-body.y);this.activeCar.group.rotation.y=vehicle.heading;
    this.activeCar.frontWheels.forEach(w=>w.rotation.y=vehicle.steering);
    const feedback=state?(state.collisionVisible||state.lines.size?'danger':(state.inside&&state.angleError<=5*Math.PI/180)?'success':'neutral'):undefined;
    (this.targetMesh.material as THREE.MeshBasicMaterial).color.set(feedback==='danger'?'#f28b72':feedback==='success'?'#d9f38b':'#d1ed89');
    for(const [id,mesh] of this.boundaryMeshes)(mesh.material as THREE.MeshStandardMaterial).color.set(state?.lines.has(id)?'#ff9377':'#e8edda');
    const camera=this.mode==='top'?this.top:this.outside;
    this.guides.show(!!state&&this.guidesEnabled&&!this.reviewing&&!this.routeOverlay.visible);
    this.guides.update(vehicle,this.scenario.obstacles,camera,this.container.clientWidth,this.container.clientHeight,this.guideDistance);
    if(redrawOverlay)this.routeOverlay.draw(camera,this.container.clientWidth,this.container.clientHeight);
    this.collisionMarker.update(state?.collision,camera,this.container.clientWidth,this.container.clientHeight);
    this.renderer.render(this.scene,camera);
  }
  destroy() {this.alive=false;this.resizeObserver.disconnect();this.renderer.domElement.removeEventListener('webglcontextlost',this.contextLost);this.clearWorld();this.guides.destroy();this.routeOverlay.destroy();this.collisionMarker.destroy();this.renderer.dispose();this.renderer.domElement.remove();}
}

import * as THREE from 'three';
import type { CollisionContact } from './simulation';

export class CollisionMarker {
  readonly group=new THREE.Group();
  private label=document.createElement('span');
  constructor(container:HTMLElement){
    const material=new THREE.MeshBasicMaterial({color:'#ff8c77',side:THREE.DoubleSide,depthTest:false,depthWrite:false});
    const ring=new THREE.Mesh(new THREE.RingGeometry(.19,.27,36),material);ring.rotation.x=-Math.PI/2;
    const crossA=new THREE.Mesh(new THREE.PlaneGeometry(.72,.045),material);crossA.rotation.x=-Math.PI/2;crossA.rotation.z=Math.PI/4;
    const crossB=new THREE.Mesh(new THREE.PlaneGeometry(.72,.045),material);crossB.rotation.x=-Math.PI/2;crossB.rotation.z=-Math.PI/4;
    this.group.add(ring,crossA,crossB);this.group.children.forEach(mesh=>mesh.renderOrder=20);
    this.label.className='collision-contact-label';this.label.setAttribute('role','note');this.label.hidden=true;
    container.append(this.label);this.group.visible=false;
  }
  reset(){this.group.visible=false;this.label.hidden=true;}
  update(contact:CollisionContact|undefined,camera:THREE.Camera,width:number,height:number){
    this.group.visible=!!contact;this.label.hidden=!contact;if(!contact)return;
    const point=new THREE.Vector3(contact.point.x,.09,-contact.point.y);
    this.group.position.copy(point);
    const unitsPerPixel=camera instanceof THREE.OrthographicCamera?(camera.right-camera.left)/width:2*camera.position.distanceTo(point)*Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov/2))/height;
    this.group.scale.setScalar(Math.max(1,unitsPerPixel*18/.54));
    camera.updateMatrixWorld();point.project(camera);
    const x=(point.x+1)/2*width,y=(1-point.y)/2*height;
    this.label.hidden=point.z< -1||point.z>1||x<0||x>width||y<0||y>height;
    this.label.textContent=`${contact.part} · 碰撞点`;
    this.label.style.left=`${Math.max(65,Math.min(width-65,x))}px`;
    this.label.style.top=`${Math.max(35,Math.min(height-25,y-22))}px`;
  }
  destroy(){
    const materials=new Set<THREE.Material>();
    this.group.children.forEach(node=>{const mesh=node as THREE.Mesh;mesh.geometry.dispose();materials.add(mesh.material as THREE.Material);});
    materials.forEach(material=>material.dispose());this.group.clear();this.label.remove();
  }
}

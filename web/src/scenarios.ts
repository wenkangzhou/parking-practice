import { CAR, type Boundary, type CurbExercise, type Obstacle, type ParkingProject, type ParkingSide, type Scenario } from './simulation';
import { getVehicleSpec, type VehicleModelId } from './vehicles';
import { DEFAULT_ROAD_WIDTH, ROAD_WIDTHS, type RoadWidthId } from './road-widths';

const radius=CAR.wheelbase/Math.tan(CAR.maxSteering);
const walls=(left:number,right:number,bottom:number,top:number):Obstacle[]=>[
  {id:'bottom',x:(left+right)/2,y:bottom-.2,length:right-left+.8,width:.4,heading:0,kind:'curb'},
  {id:'top',x:(left+right)/2,y:top+.2,length:right-left+.8,width:.4,heading:0,kind:'curb'},
  {id:'left',x:left-.2,y:(bottom+top)/2,length:.4,width:top-bottom,heading:0,kind:'curb'},
  {id:'right',x:right+.2,y:(bottom+top)/2,length:.4,width:top-bottom,heading:0,kind:'curb'},
];
const vertical=(id:string,x:number,y:number,length:number):Boundary=>({id,x,y,length,width:.08,heading:Math.PI/2});
const horizontal=(id:string,x:number,y:number,length:number):Boundary=>({id,x,y,length,width:.08,heading:0});

export const curbExercises = {
  'tail-out': { label: '车头近，车尾远', description: '车头已贴近路沿。给车头留出转向空间，把车尾挪过来，再把车身摆平。', angle: -6, gap: .22, centerX: 0 },
  'parallel-far': { label: '平行但离边远', description: '车身已与路沿平行。用两段转向把整车朝路沿侧移，收尾时恢复平行。', angle: 0, gap: .60, centerX: .65 },
} satisfies Record<CurbExercise, { label: string; description: string; angle: number; gap: number; centerX: number }>;

function withCurbExercise(scenario: Scenario, modelId: VehicleModelId, curbExercise: CurbExercise): Scenario {
  const spec = getVehicleSpec(modelId);
  const exercise = curbExercises[curbExercise];
  const heading = exercise.angle * Math.PI / 180;
  const centerY = exercise.gap - scenario.target.width / 2
    + spec.length / 2 * Math.abs(Math.sin(heading)) + spec.width / 2 * Math.cos(heading);
  return {
    ...scenario, curbExercise, title: '贴边微调', english: 'CURB PRACTICE', description: exercise.description,
    spawn: {
      x: exercise.centerX - spec.centerOffset * Math.cos(heading),
      y: centerY - spec.centerOffset * Math.sin(heading),
      heading,
    },
    tips: [
      { title: '观察前后余量', text: '比较车头和车尾距路沿的读数。转向时也留意两端的邻车。' },
      { title: '分段慢挪', text: '等方向盘转到位再踩踏板。松开等车停稳，用本段厘米数对照每一把行驶距离。' },
      { title: '停稳确认', text: '整车入位后，把车身摆平，核对前后距路沿的读数。' },
    ],
  };
}

function practiceTips(project: ParkingProject, side: ParkingSide): Scenario['tips'] {
  const entryTurn = side === 'left' ? '左' : '右';
  const counterTurn = side === 'left' ? '右' : '左';
  if (project === 'parallel') {
    return [
      { title: `向${entryTurn}倒入`, text: `R 挡，向${entryTurn}转向，让车尾慢慢进入车位。` },
      { title: '回正观察', text: '留意前后车的距离，必要时停下来调整。' },
      { title: `向${counterTurn}收头`, text: `向${counterTurn}转向收进车头，让车身与路沿平行。` },
      { title: '确认停车', text: '入位后停稳，可继续修正，满意后点击“停车完毕”。' },
    ];
  }
  return [
    { title: `向${entryTurn}转向`, text: `R 挡，车尾向${entryTurn}侧车位靠近，留意车头外摆。` },
    { title: '观察库角', text: '慢慢调整转向，避免车身扫到车位侧边。' },
    { title: '车身摆正', text: '车身与两侧库线平行后，按 C 回正。' },
    { title: '确认停车', text: '车头朝库口，停稳后点击“停车完毕”提交评分。' },
  ];
}

export const scenarios = {
  'parallel-right': {
    id:'parallel-right',project:'parallel',side:'right',title:'侧方停车',short:'在两车之间，从容入位',english:'PARALLEL PARKING',
    description:'练习转向、回正和收车头，找到车身与路沿的距离感。',
    spawn:{x:4,y:2.8,heading:0},
    target:{x:0,y:0,length:7.5,width:2.8,heading:0},
    obstacles:[...walls(-11.5,12,-1.4,7.8),
      {id:'front-car',x:6.3,y:0,length:4.5,width:1.8,heading:0,kind:'car',color:'#8da2a3'},
      {id:'rear-car',x:-6.3,y:0,length:4.5,width:1.8,heading:0,kind:'car',color:'#a8b6a3'},
    ],
    boundaries:[vertical('bay-front',3.79,0,2.8),vertical('bay-rear',-3.79,0,2.8),horizontal('bay-curb',0,-1.44,7.5),{...horizontal('entry',0,1.4,7.5),entry:true}],
    view:{minX:-12.2,maxX:12.7,minY:-3,maxY:8.7},
    tips:practiceTips('parallel','right'),
  },
  'reverse-bay-right': {
    id:'reverse-bay-right',project:'reverse-bay',side:'right',title:'倒车入库',short:'让车尾先入，车身摆正',english:'REVERSE BAY PARKING',
    description:'观察库角与车身夹角，练习转弯入库和方向修正。',
    spawn:{x:radius,y:3.1,heading:0},
    target:{x:0,y:-2.9,length:5.8,width:2.8,heading:Math.PI/2},
    obstacles:[...walls(-10.3,11.8,-5.8,7.2),
      {id:'left-car',x:-3.4,y:-2.9,length:4.5,width:1.8,heading:Math.PI/2,kind:'car',color:'#a8b6a3'},
      {id:'right-car',x:3.4,y:-2.9,length:4.5,width:1.8,heading:Math.PI/2,kind:'car',color:'#8da2a3'},
    ],
    boundaries:[vertical('bay-left',-1.44,-2.9,5.8),vertical('bay-right',1.44,-2.9,5.8),horizontal('bay-back',0,-5.84,2.8),{...horizontal('entry',0,0,2.8),entry:true}],
    view:{minX:-11,maxX:12.5,minY:-7.2,maxY:8.1},
    tips:practiceTips('reverse-bay','right'),
  },
} satisfies Record<`${ParkingProject}-right`, Scenario>;

// Reflect across the direction of travel. Keep rectangle IDs tied to their original obstacle or line.
function mirrorPose<T extends { y:number; heading:number }>(pose:T):T {
  return {...pose,y:-pose.y,heading:-pose.heading};
}

export function scenarioForVehicle(id:Scenario['id'],modelId:VehicleModelId,nearbyCars=true,roadWidth:RoadWidthId=DEFAULT_ROAD_WIDTH,curbExercise?:CurbExercise):Scenario {
  const parallel=id.startsWith('parallel-');
  const base=scenarios[parallel?'parallel-right':'reverse-bay-right'];
  const spec=getVehicleSpec(modelId);
  const width=parallel?ROAD_WIDTHS[roadWidth].parallel:ROAD_WIDTHS[roadWidth].reverse;
  const entryY=parallel?1.4:0;
  const farEdge=entryY+width,curbY=farEdge+(nearbyCars?1.8:0);
  const oppositeCars:Obstacle[]=nearbyCars?[-6,0,6].map((x,i)=>({id:`opposite-car-${i}`,kind:'car',x,y:farEdge+.9,length:4.5,width:1.8,heading:0,color:i%2?'#9eab9b':'#8da2a3'})):[];
  const curbs=parallel?walls(-11.5,12,-1.4,curbY):walls(-10.3,11.8,-5.8,curbY);
  const road={preset:roadWidth,width,entryY,nearbyCars};
  const view={...base.view,maxY:curbY+.9};
  const spawn={...base.spawn,x:parallel?base.spawn.x:spec.wheelbase/Math.tan(spec.maxSteering)-(roadWidth==='narrow'?.25:0),y:!parallel&&roadWidth==='narrow'?2.7:base.spawn.y};
  const obstacles=[...curbs,...(nearbyCars?base.obstacles.filter(o=>o.kind==='car'):[]),...oppositeCars];
  const setup: Scenario = {...base,id,obstacles,road,view,spawn};
  const scenario = parallel && curbExercise ? withCurbExercise(setup, modelId, curbExercise) : setup;
  if(id.endsWith('-right')) return scenario;
  return {
    ...scenario,side:'left',spawn:mirrorPose(scenario.spawn),target:mirrorPose(scenario.target),
    obstacles:obstacles.map(mirrorPose),boundaries:base.boundaries.map(mirrorPose),
    road:{...road,entryY:-entryY},view:{...view,minY:-view.maxY,maxY:-view.minY},
    tips:scenario.curbExercise ? scenario.tips : practiceTips(base.project,'left'),
  };
}

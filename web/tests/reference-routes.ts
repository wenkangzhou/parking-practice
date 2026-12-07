import { STEP, Simulation, emptyInput, type Input, type ParkingProject, type ParkingSide } from '../src/simulation';
import { getVehicleSpec, type VehicleModelId } from '../src/vehicles';

export type Action = { input: Partial<Input>; ticks: number; note: string };
export function routesForVehicle(modelId:VehicleModelId,reverseStartY=3.1,side:ParkingSide='right') {
  const CAR=getVehicleSpec(modelId);
  const radius=CAR.wheelbase/Math.tan(CAR.maxSteering);
  const drivingTicks=(distance:number)=>Math.round((distance+CAR.maxSpeed**2/(2*.6)-CAR.maxSpeed**2/(2*3))/CAR.maxSpeed/STEP);
  const drive=(distance:number,note:string):Action[]=>[
    {input:{drive:true},ticks:drivingTicks(distance),note},
    {input:{brake:true},ticks:15,note:'刹车停稳'},
  ];
  const entryTurn:Partial<Input>=side==='right'?{right:true}:{left:true};
  const counterTurn:Partial<Input>=side==='right'?{left:true}:{right:true};
  return {
    parallel:[
      {input:entryTurn,ticks:32,note:'停稳后向车位打满'},
      ...drive(radius*Math.acos(1-2.8/(2*radius)),'转向倒入'),
      {input:counterTurn,ticks:64,note:'停稳后向相反方向打满'},
      ...drive(radius*Math.acos(1-2.8/(2*radius)),'反打收车头'),
      {input:{center:true},ticks:32,note:'回正'},
      {input:{},ticks:65,note:'保持停稳'},
    ],
    'reverse-bay':[
      {input:entryTurn,ticks:32,note:'停稳后向车位打满'},
      ...drive(radius*Math.PI/2,'转向倒车 90 度'),
      {input:{center:true},ticks:32,note:'回正'},
      ...drive(2.9+CAR.centerOffset+reverseStartY-radius,'直线倒入'),
      {input:{},ticks:65,note:'保持停稳'},
    ],
  } satisfies Record<ParkingProject,Action[]>;
}
const sedanRoutes=routesForVehicle('sedan');
export const referenceRoutes={'parallel-right':sedanRoutes.parallel,'reverse-bay-right':sedanRoutes['reverse-bay']};
export function runActions(sim:Simulation,actions:Action[]) {
  for(const action of actions)for(let i=0;i<action.ticks;i++)sim.step({...emptyInput(),...action.input});
  return sim;
}

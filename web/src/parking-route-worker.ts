import { findCurbRoute, findParkingRoute, type RouteRequest, type RouteResult } from './parking-route';

self.addEventListener('message', (event: MessageEvent<RouteRequest>) => {
  const { vehicle, scenario, goal } = event.data;
  if (goal === 'curb') {
    self.postMessage(findCurbRoute(vehicle, scenario));
    return;
  }
  const steps = findParkingRoute(vehicle, scenario);
  const result: RouteResult = steps?.length ? { status: 'route', steps } : { status: steps ? 'already' : 'unavailable' };
  self.postMessage(result);
});

import { findParkingRoute } from './parking-route';
import type { Scenario, Vehicle } from './simulation';

self.addEventListener('message', (event: MessageEvent<{ vehicle: Vehicle; scenario: Scenario }>) => {
  self.postMessage(findParkingRoute(event.data.vehicle, event.data.scenario) ?? null);
});

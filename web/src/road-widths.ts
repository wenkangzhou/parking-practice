export const ROAD_WIDTHS = {
  wide: {name:'宽松',parallel:6,reverse:6.4},
  standard: {name:'标准',parallel:4.6,reverse:5.4},
  narrow: {name:'狭窄',parallel:3.8,reverse:5},
} as const;
export type RoadWidthId=keyof typeof ROAD_WIDTHS;
export const DEFAULT_ROAD_WIDTH:RoadWidthId='standard';

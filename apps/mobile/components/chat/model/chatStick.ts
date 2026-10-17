export interface ListMetrics {
  readonly offset: number;
  readonly contentHeight: number;
  readonly viewportHeight: number;
}

export const EMPTY_METRICS: ListMetrics = { offset: 0, contentHeight: 0, viewportHeight: 0 };

export interface StickGate {
  readonly dragging: boolean;
  readonly landing: boolean;
  readonly endProven: boolean;
  readonly listFollows: boolean;
}

export const stickAllowed = ({ dragging, landing, endProven, listFollows }: StickGate) =>
  !(dragging || landing || listFollows) && endProven;

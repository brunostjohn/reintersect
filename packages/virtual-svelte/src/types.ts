export type SensorKind = "wheel" | "touch" | "keys" | "trackDrag";

export type SensorEvent =
  | { type: "input"; kind: SensorKind; momentum: boolean }
  | { type: "settle" };

export type SensorListener = (event: SensorEvent) => void;

export type ProgOwner = "restore" | "permalink" | "jump" | "initialEnd" | "followEnd";

export type OwnershipState =
  | { kind: "userIdle" }
  | { kind: "userScrolling"; input: SensorKind; momentum: boolean }
  | { kind: "prog"; owner: ProgOwner };

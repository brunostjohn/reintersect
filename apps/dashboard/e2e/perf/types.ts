export interface FrameSample {
  t: number;
  delta: number;
}

export interface TextSample {
  t: number;
  length: number;
}

export interface LoafScript {
  invoker: string;
  sourceFunctionName: string;
  sourceURL: string;
  duration: number;
}

export interface LoafRecord {
  startTime: number;
  duration: number;
  blockingDuration: number;
  renderStart: number;
  styleAndLayoutStart: number;
  scripts: LoafScript[];
}

export interface TimedEntry {
  startTime: number;
  duration: number;
}

export interface EventRecord extends TimedEntry {
  name: string;
  interactionId: number;
}

export interface ShiftRecord {
  startTime: number;
  value: number;
}

export interface NamedEntry extends TimedEntry {
  name: string;
  entryType: string;
}

export interface AgentPerfSnapshot {
  startedAt: number;
  stoppedAt: number;
  frames: FrameSample[];
  textSamples: TextSample[];
  centerSamples: number;
  blankFrames: number;
  placeholderFrames: number;
  missingScrollerFrames: number;
  loaf: LoafRecord[];
  longtasks: TimedEntry[];
  events: EventRecord[];
  shifts: ShiftRecord[];
  reconcile: TimedEntry[];
  virtEntries: NamedEntry[];
  mountedRows: number;
}

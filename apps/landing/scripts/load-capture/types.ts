export type ViewportName = "desktop" | "mobile";

export type CacheMode = "cold" | "warm";

export type ThrottleName = "none" | "fast3g" | "slow4g";

export interface ViewportPreset {
  width: number;
  height: number;
  deviceScaleFactor: number;
  gridColumns: number;
  gridRows: number;
}

export interface ThrottlePreset {
  latency: number;
  download: number;
  upload: number;
}

export interface CaptureOptions {
  origin: string;
  label: string;
  viewport: ViewportName;
  cache: CacheMode;
  at: string;
  throttle: ThrottleName;
  cpu: number;
  scroll: boolean;
  allowGoogleFonts: boolean;
  repeat: number;
  out: string;
  settleMs: number;
  quietMs: number;
}

export interface FontProbe {
  weight: number;
  size: number;
  sample: string | null;
  fallback: string;
}

export interface ProbeDefinition {
  id: string;
  selector: string;
  font: FontProbe | null;
}

export interface SectionDefinition {
  id: string;
  selector: string;
}

export interface RecorderConfig {
  probes: ProbeDefinition[];
  family: string;
  ditherSelector: string;
  ditherResolvedSelector: string;
  remoteSelector: string;
  fontDeadlineMs: number;
  fontWidthEpsilon: number;
  styleProperties: string[];
}

export interface RecordedEvent {
  at: number;
  kind: string;
  [detail: string]: unknown;
}

export interface ProbeSnapshot {
  probeId: string;
  phase: string;
  at: number;
  present: boolean;
  rect: number[] | null;
  scrollY: number;
  text: string | null;
  styles: Record<string, string> | null;
}

export interface RecorderMarks {
  t0: boolean;
  fcp: boolean;
  hydration: boolean;
  fontsApplied: boolean;
  dither: boolean;
  remote: boolean;
}

export interface RecorderState {
  events: RecordedEvent[];
  lastShiftAt: number;
  lastMutationAt: number;
  firstMutationAt: number | null;
  mutations: number;
  fontApplied: Record<string, number | null>;
  snapshots: Record<string, ProbeSnapshot[]>;
}

export interface RecorderBridge {
  state: RecorderState;
  marks: RecorderMarks;
  snapshot: (phase: string) => ProbeSnapshot[];
  drain: () => RecorderState;
  allFontsApplied: () => boolean;
}

export interface FrameRecord {
  index: number;
  file: string;
  epochMs: number;
  msSinceNavStart: number;
  scrollOffsetY: number;
  deviceWidth: number;
  deviceHeight: number;
}

export interface RegionBand {
  id: string;
  rowStart: number;
  rowEnd: number;
  text: boolean;
}

export interface FrameStat {
  index: number;
  diffRatio: number;
  meanDelta: number;
  regions: Record<string, number>;
}

export interface SectionCapture {
  id: string;
  enteredAtMs: number | null;
  settledAtMs: number | null;
  settleTimedOut: boolean;
  shots: string[];
}

export interface ProbeDrift {
  probeId: string;
  property: string;
  fromPhase: string;
  toPhase: string;
  from: string;
  to: string;
}

export interface ShiftSourceSummary {
  path: string;
  text: string | null;
  count: number;
  value: number;
  maxDelta: number;
}

export interface FontSubset {
  url: string;
  family: string | null;
  unicodeRange: string | null;
  status: string | null;
  startMs: number | null;
  endMs: number | null;
  deliveryType: string;
  transferSize: number;
}

export interface StylesheetSummary {
  url: string;
  startMs: number | null;
  responseEndMs: number | null;
  renderBlocking: string | null;
  deliveryType: string;
  transferSize: number;
}

export interface FontResourceTiming extends StylesheetSummary {
  family: string | null;
  unicodeRange: string | null;
  status: string | null;
}

export interface FontFaceRule {
  family: string;
  unicodeRange: string;
  weight: string;
  style: string;
  display: string;
  urls: string[];
}

export interface DocumentFacts {
  assetHashes: string[];
  preloadedFontUrls: string[];
  preloadMatchedFontFaceUrl: boolean;
  fontFaceRules: FontFaceRule[];
  stylesheets: StylesheetSummary[];
  fontResources: FontResourceTiming[];
  domContentLoadedMs: number | null;
  loadMs: number | null;
}

export interface SummaryFrames {
  total: number;
  firstMs: number | null;
  lastMs: number | null;
  firstContentFrame: number | null;
  firstFrameMatchingSettled: number | null;
  framesDifferingFromSettled: number;
  framesDifferingInTextRegions: number;
  fallbackFontFrames: Record<string, number[]>;
  regionQuietFrom: Record<string, number | null>;
}

export interface SectionSummary {
  enteredFrame: number | null;
  settledFrame: number | null;
  enteredAtMs: number | null;
  settledAtMs: number | null;
  settleTimedOut: boolean;
  cls: number;
  shiftSources: ShiftSourceSummary[];
  probeDrift: ProbeDrift[];
  shots: string[];
}

export interface LoadSummary {
  run: {
    label: string;
    origin: string;
    viewport: ViewportName;
    cache: CacheMode;
    at: string;
    throttle: ThrottleName;
    cpu: number;
    repeat: number;
    browserVersion: string;
    startedAt: string;
    assetHashes: string[];
  };
  timings: {
    firstPaintMs: number | null;
    fcpMs: number | null;
    lcpMs: number | null;
    domContentLoadedMs: number | null;
    loadMs: number | null;
    hydrationStartMs: number | null;
    ditherResolvedMs: number | null;
    remoteSettledMs: number | null;
    settledMs: number | null;
    settleTimedOut: boolean;
  };
  cls: {
    total: number;
    byPhase: { preHydration: number; hydrationToFonts: number; postFonts: number };
    bySource: ShiftSourceSummary[];
  };
  fonts: {
    appliedMs: Record<string, number | null>;
    subsets: FontSubset[];
    preloadMatchedFontFaceUrl: boolean;
  };
  stylesheets: StylesheetSummary[];
  probeDrift: ProbeDrift[];
  frames: SummaryFrames;
  sections: Record<string, SectionSummary> | null;
}

declare global {
  interface Window {
    __loadCapture: RecorderBridge;
    __settledSignature: number[];
  }
}

import type {
  CaptureOptions,
  DocumentFacts,
  FrameRecord,
  LoadSummary,
  ProbeDrift,
  ProbeSnapshot,
  RecordedEvent,
  RecorderState,
  SectionCapture,
  SectionSummary,
  ShiftSourceSummary,
  SummaryFrames,
} from "./types.ts";

const PHASE_ORDER = ["t0", "fcp", "hydration-start", "fonts-applied", "settle"];

const round = (value: number) => Math.round(value * 100_000) / 100_000;

interface ShiftSourceRecord {
  path: string;
  text: string | null;
  previousRect: number[] | null;
  currentRect: number[] | null;
}

interface ShiftEvent {
  at: number;
  startTime: number;
  value: number;
  hadRecentInput: boolean;
  sources: ShiftSourceRecord[];
}

const shiftsOf = (events: RecordedEvent[]) =>
  events
    .filter((event) => event.kind === "layout-shift")
    .map((event) => event as unknown as ShiftEvent)
    .filter((shift) => !shift.hadRecentInput);

const rectDelta = (from: number[] | null, to: number[] | null) =>
  from && to
    ? Math.max(...from.map((value, position) => Math.abs(value - (to[position] ?? 0))))
    : 0;

const clsOf = (shifts: ShiftEvent[]) =>
  round(shifts.reduce((total, shift) => total + shift.value, 0));

const sourcesOf = (shifts: ShiftEvent[]) => {
  const grouped = new Map<string, ShiftSourceSummary>();
  for (const shift of shifts) {
    for (const source of shift.sources ?? []) {
      const current = grouped.get(source.path);
      grouped.set(source.path, {
        path: source.path,
        text: current?.text ?? source.text,
        count: (current?.count ?? 0) + 1,
        value: round((current?.value ?? 0) + shift.value),
        maxDelta: Math.max(
          current?.maxDelta ?? 0,
          round(rectDelta(source.previousRect, source.currentRect)),
        ),
      });
    }
  }
  return [...grouped.values()].sort((left, right) => right.value - left.value);
};

const entryOf = (event: RecordedEvent | undefined) =>
  event?.entry as { name?: string; startTime?: number } | undefined;

const paintMs = (events: RecordedEvent[], name: string) =>
  entryOf(events.find((event) => event.kind === "paint" && entryOf(event)?.name === name))
    ?.startTime ?? null;

export const firstContentfulPaintMs = (events: RecordedEvent[]) =>
  paintMs(events, "first-contentful-paint");

const lcpMs = (events: RecordedEvent[]) =>
  entryOf(events.filter((event) => event.kind === "largest-contentful-paint").at(-1))?.startTime ??
  null;

const markerMs = (events: RecordedEvent[], kind: string) =>
  events.find((event) => event.kind === kind)?.at ?? null;

const documentRect = ({ rect, scrollY }: ProbeSnapshot) =>
  rect ? [rect[0], (rect[1] ?? 0) + scrollY, rect[2], rect[3]] : null;

const driftBetween = (
  snapshots: Record<string, ProbeSnapshot[]>,
  fromPhase: string,
  toPhase: string,
): ProbeDrift[] => {
  const before = snapshots[fromPhase];
  const after = snapshots[toPhase];
  if (!(before && after)) return [];

  return before.flatMap((row) => {
    const later = after.find((candidate) => candidate.probeId === row.probeId);
    if (!later) return [];
    const changed = Object.entries(row.styles ?? {}).flatMap(([property, value]) =>
      later.styles?.[property] === value
        ? []
        : [
            {
              probeId: row.probeId,
              property,
              fromPhase,
              toPhase,
              from: value,
              to: later.styles?.[property] ?? "",
            },
          ],
    );
    const from = JSON.stringify(documentRect(row));
    const to = JSON.stringify(documentRect(later));
    if (from === to) return changed;
    return [...changed, { probeId: row.probeId, property: "rect", fromPhase, toPhase, from, to }];
  });
};

const frameAt = (frames: FrameRecord[], ms: number | null) =>
  ms === null ? null : (frames.find((frame) => frame.msSinceNavStart >= ms)?.index ?? null);

export interface SummaryInput {
  options: CaptureOptions;
  repeatIndex: number;
  startedAt: string;
  browserVersion: string;
  state: RecorderState;
  facts: DocumentFacts;
  frames: FrameRecord[];
  frameSummary: SummaryFrames;
  sectionCaptures: SectionCapture[] | null;
  settleTimedOut: boolean;
}

export const buildSummary = (input: SummaryInput): LoadSummary => {
  const { options, state, facts } = input;
  const shifts = shiftsOf(state.events);
  const hydrationStartMs = state.firstMutationAt;
  const appliedValues = Object.values(state.fontApplied);
  const fontsAppliedMs = appliedValues.includes(null)
    ? Number.POSITIVE_INFINITY
    : Math.max(0, ...appliedValues.map((value) => value ?? 0));
  const phaseOf = (shift: ShiftEvent) => {
    if (hydrationStartMs === null || shift.startTime < hydrationStartMs) return "preHydration";
    if (shift.startTime < fontsAppliedMs) return "hydrationToFonts";
    return "postFonts";
  };
  const clsInPhase = (phase: string) => clsOf(shifts.filter((shift) => phaseOf(shift) === phase));
  const presentPhases = PHASE_ORDER.filter((phase) => state.snapshots[phase]);

  const sections = input.sectionCaptures
    ? Object.fromEntries(
        input.sectionCaptures.map((capture) => {
          const from = capture.enteredAtMs ?? 0;
          const to = capture.settledAtMs ?? Number.POSITIVE_INFINITY;
          const inside = shifts.filter((shift) => shift.startTime >= from && shift.startTime <= to);
          return [
            capture.id,
            {
              enteredFrame: frameAt(input.frames, capture.enteredAtMs),
              settledFrame: frameAt(input.frames, capture.settledAtMs),
              enteredAtMs: capture.enteredAtMs,
              settledAtMs: capture.settledAtMs,
              settleTimedOut: capture.settleTimedOut,
              cls: clsOf(inside),
              shiftSources: sourcesOf(inside),
              probeDrift: driftBetween(
                state.snapshots,
                `section:${capture.id}:entered`,
                `section:${capture.id}:settled`,
              ),
              shots: capture.shots,
            } satisfies SectionSummary,
          ];
        }),
      )
    : null;

  return {
    run: {
      label: options.label,
      origin: options.origin,
      viewport: options.viewport,
      cache: options.cache,
      at: options.at,
      throttle: options.throttle,
      cpu: options.cpu,
      repeat: input.repeatIndex,
      browserVersion: input.browserVersion,
      startedAt: input.startedAt,
      assetHashes: facts.assetHashes,
    },
    timings: {
      firstPaintMs: paintMs(state.events, "first-paint"),
      fcpMs: paintMs(state.events, "first-contentful-paint"),
      lcpMs: lcpMs(state.events),
      domContentLoadedMs: facts.domContentLoadedMs,
      loadMs: facts.loadMs,
      hydrationStartMs,
      ditherResolvedMs: markerMs(state.events, "dither:resolved"),
      remoteSettledMs: markerMs(state.events, "waitlist:count-resolved"),
      settledMs: state.snapshots.settle?.[0]?.at ?? null,
      settleTimedOut: input.settleTimedOut,
    },
    cls: {
      total: clsOf(shifts),
      byPhase: {
        preHydration: clsInPhase("preHydration"),
        hydrationToFonts: clsInPhase("hydrationToFonts"),
        postFonts: clsInPhase("postFonts"),
      },
      bySource: sourcesOf(shifts),
    },
    fonts: {
      appliedMs: state.fontApplied,
      subsets: facts.fontResources.map((resource) => ({
        url: resource.url,
        family: resource.family,
        unicodeRange: resource.unicodeRange,
        status: resource.status,
        startMs: resource.startMs,
        endMs: resource.responseEndMs,
        deliveryType: resource.deliveryType,
        transferSize: resource.transferSize,
      })),
      preloadMatchedFontFaceUrl: facts.preloadMatchedFontFaceUrl,
    },
    stylesheets: facts.stylesheets,
    probeDrift: presentPhases.flatMap((phase, position) =>
      position === 0
        ? []
        : driftBetween(state.snapshots, presentPhases[position - 1] ?? phase, phase),
    ),
    frames: input.frameSummary,
    sections,
  };
};

import type { Page } from "@playwright/test";
import type {
  AgentPerfSnapshot,
  EventRecord,
  FrameSample,
  LoafRecord,
  LoafScript,
  ShiftRecord,
  TextSample,
  TimedEntry,
} from "./types.ts";

const AUTOSTART_KEY = "agent-perf:autostart";

interface LoafTiming extends PerformanceEntry {
  blockingDuration: number;
  renderStart: number;
  styleAndLayoutStart: number;
  scripts: LoafScript[];
}

interface EventTiming extends PerformanceEntry {
  interactionId?: number;
}

interface EventObserverInit extends PerformanceObserverInit {
  durationThreshold: number;
}

interface LayoutShiftTiming extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}

interface ProbeStartOptions {
  trackText?: boolean;
}

interface ProbeRun {
  startedAt: number;
  stoppedAt: number;
  lastFrameAt: number;
  trackText: boolean;
  frames: FrameSample[];
  textSamples: TextSample[];
  centerSamples: number;
  blankFrames: number;
  placeholderFrames: number;
  missingScrollerFrames: number;
}

interface ProbeHandles {
  run: ProbeRun;
  frameRequest: number;
  scroller: Element | undefined;
}

interface AgentPerfApi {
  sampling: boolean;
  start: (options?: ProbeStartOptions) => void;
  stop: () => void;
  snapshot: () => AgentPerfSnapshot;
}

interface AgentPerfWindow {
  __agentPerf: AgentPerfApi;
}

const agentPerfProbe = (autostartKey: string) => {
  if (window.top !== window) return;

  const loafFrames: LoafRecord[] = [];
  const longtasks: TimedEntry[] = [];
  const events: EventRecord[] = [];
  const shifts: ShiftRecord[] = [];

  const newRun = (trackText: boolean): ProbeRun => ({
    startedAt: performance.now(),
    stoppedAt: 0,
    lastFrameAt: 0,
    trackText,
    frames: [],
    textSamples: [],
    centerSamples: 0,
    blankFrames: 0,
    placeholderFrames: 0,
    missingScrollerFrames: 0,
  });
  const handles: ProbeHandles = { run: newRun(false), frameRequest: 0, scroller: undefined };

  const observe = (init: PerformanceObserverInit, record: (entry: PerformanceEntry) => void) => {
    if (!PerformanceObserver.supportedEntryTypes.includes(init.type ?? "")) return;

    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) record(entry);
    });
    observer.observe(init);
  };

  observe({ type: "long-animation-frame", buffered: true }, (entry) => {
    const frame = entry as LoafTiming;
    loafFrames.push({
      startTime: frame.startTime,
      duration: frame.duration,
      blockingDuration: frame.blockingDuration,
      renderStart: frame.renderStart,
      styleAndLayoutStart: frame.styleAndLayoutStart,
      scripts: frame.scripts.map(({ invoker, sourceFunctionName, sourceURL, duration }) => ({
        invoker,
        sourceFunctionName,
        sourceURL,
        duration,
      })),
    });
  });
  observe({ type: "longtask", buffered: true }, ({ startTime, duration }) => {
    longtasks.push({ startTime, duration });
  });

  const eventInit: EventObserverInit = { type: "event", buffered: true, durationThreshold: 16 };
  observe(eventInit, (entry) => {
    const timing = entry as EventTiming;
    events.push({
      name: timing.name,
      startTime: timing.startTime,
      duration: timing.duration,
      interactionId: timing.interactionId ?? 0,
    });
  });
  observe({ type: "layout-shift", buffered: true }, (entry) => {
    const shift = entry as LayoutShiftTiming;
    if (!shift.hadRecentInput) shifts.push({ startTime: shift.startTime, value: shift.value });
  });

  const resolveScroller = () => {
    if (handles.scroller?.isConnected !== true) {
      handles.scroller = [...document.querySelectorAll('[role="log"]')].find(
        (element) => element.closest("[data-vrow-index]") === null,
      );
    }
    return handles.scroller;
  };

  const sampleCenter = (scroller: Element) => {
    const { run } = handles;
    const bounds = scroller.getBoundingClientRect();
    const hit = document.elementFromPoint(
      bounds.left + bounds.width / 2,
      bounds.top + bounds.height / 2,
    );
    const row = hit?.closest("[data-vrow-index]") ?? null;
    run.centerSamples += 1;

    if (row === null || !scroller.contains(row)) {
      run.blankFrames += 1;
      return;
    }

    const content = row.firstElementChild;
    if (
      content === null ||
      content.getAttribute("aria-hidden") === "true" ||
      content.hasAttribute("data-zero-virtual-placeholder")
    ) {
      run.placeholderFrames += 1;
    }
  };

  const agentPerfFrame = (now: number) => {
    if (!api.sampling) return;

    const { run } = handles;
    if (run.lastFrameAt > 0) run.frames.push({ t: now, delta: now - run.lastFrameAt });
    run.lastFrameAt = now;

    const scroller = resolveScroller();
    if (scroller === undefined) run.missingScrollerFrames += 1;
    else sampleCenter(scroller);
    if (run.trackText) run.textSamples.push({ t: now, length: scroller?.textContent?.length ?? 0 });

    handles.frameRequest = requestAnimationFrame(agentPerfFrame);
  };

  const api: AgentPerfApi = {
    sampling: false,
    start: (options = {}) => {
      cancelAnimationFrame(handles.frameRequest);
      handles.run = newRun(options.trackText === true);
      api.sampling = true;
      handles.frameRequest = requestAnimationFrame(agentPerfFrame);
    },
    stop: () => {
      api.sampling = false;
      cancelAnimationFrame(handles.frameRequest);
      handles.run.stoppedAt = performance.now();
    },
    snapshot: () => {
      const { run } = handles;

      return {
        startedAt: run.startedAt,
        stoppedAt: run.stoppedAt === 0 ? performance.now() : run.stoppedAt,
        frames: run.frames,
        textSamples: run.textSamples,
        centerSamples: run.centerSamples,
        blankFrames: run.blankFrames,
        placeholderFrames: run.placeholderFrames,
        missingScrollerFrames: run.missingScrollerFrames,
        loaf: loafFrames,
        longtasks,
        events,
        shifts,
        reconcile: performance
          .getEntriesByName("agent:reconcile", "measure")
          .map(({ startTime, duration }) => ({ startTime, duration })),
        virtEntries: [
          ...performance.getEntriesByType("mark"),
          ...performance.getEntriesByType("measure"),
        ]
          .filter(({ name }) => name.startsWith("virt:"))
          .map(({ name, entryType, startTime, duration }) => ({
            name,
            entryType,
            startTime,
            duration,
          })),
        mountedRows: resolveScroller()?.querySelectorAll("[data-vrow-index]").length ?? 0,
      };
    },
  };

  const readAutostart = () => {
    try {
      const stored = sessionStorage.getItem(autostartKey);
      sessionStorage.removeItem(autostartKey);
      return stored === null ? undefined : (JSON.parse(stored) as ProbeStartOptions);
    } catch {
      return undefined;
    }
  };

  Object.assign(window, { __agentPerf: api });

  const autostart = readAutostart();
  if (autostart !== undefined) api.start(autostart);
};

export const installAgentPerfProbe = (page: Page) =>
  page.addInitScript(agentPerfProbe, AUTOSTART_KEY);

export const armAgentPerfAutostart = (page: Page, options: ProbeStartOptions) =>
  page.evaluate(({ key, value }) => sessionStorage.setItem(key, JSON.stringify(value)), {
    key: AUTOSTART_KEY,
    value: options,
  });

export const startAgentPerf = (page: Page) =>
  page.evaluate(() => (window as unknown as AgentPerfWindow).__agentPerf.start());

export const stopAgentPerf = (page: Page) =>
  page.evaluate(() => (window as unknown as AgentPerfWindow).__agentPerf.stop());

export const readAgentPerf = (page: Page) =>
  page.evaluate(() => (window as unknown as AgentPerfWindow).__agentPerf.snapshot());

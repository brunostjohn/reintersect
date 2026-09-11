import type {
  ProbeDefinition,
  ProbeSnapshot,
  RecordedEvent,
  RecorderConfig,
  RecorderState,
} from "./types.ts";

export const installLoadRecorder = (config: RecorderConfig) => {
  const state: RecorderState = {
    events: [],
    lastShiftAt: 0,
    lastMutationAt: 0,
    firstMutationAt: null,
    mutations: 0,
    fontApplied: Object.fromEntries(
      config.probes.filter((probe) => probe.font).map((probe) => [probe.id, null]),
    ),
    snapshots: {},
  };
  const marks = {
    t0: false,
    fcp: false,
    hydration: false,
    fontsApplied: false,
    dither: false,
    remote: false,
  };
  const initial = { remote: null as string | null };

  const push = (event: Record<string, unknown>) => {
    state.events.push({ at: performance.now(), ...event } as RecordedEvent);
  };

  const describeNode = (node: Node | null, depth: number): string[] => {
    if (!node || depth === 0) return [];
    if (!(node instanceof Element)) return describeNode(node.parentElement, depth);
    const id = node.id ? `#${CSS.escape(node.id)}` : "";
    const classes = Array.from(node.classList, (name) => `.${CSS.escape(name)}`).join("");
    const label = `${node.localName}${id}${classes}`;
    return id ? [label] : [...describeNode(node.parentElement, depth - 1), label];
  };

  const describeRect = (rect: DOMRectReadOnly | undefined) =>
    rect
      ? [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 100) / 100)
      : null;

  const observe = (type: string, map: (entry: PerformanceEntry) => Record<string, unknown>) => {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) push(map(entry));
      });
      observer.observe({ type, buffered: true });
    } catch (error) {
      push({ kind: "observer:unsupported", type, message: String(error) });
    }
  };

  observe("layout-shift", (entry) => {
    const shift = entry as PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
      sources?: {
        node: Node | null;
        previousRect: DOMRectReadOnly;
        currentRect: DOMRectReadOnly;
      }[];
    };
    state.lastShiftAt = performance.now();
    return {
      kind: "layout-shift",
      startTime: entry.startTime,
      value: shift.value,
      hadRecentInput: shift.hadRecentInput,
      scrollY: window.scrollY,
      sources: Array.from(shift.sources ?? [], (source) => ({
        path: describeNode(source.node as Node | null, 6).join(" > "),
        text: (source.node as Node | null)?.textContent?.trim().slice(0, 60) ?? null,
        previousRect: describeRect(source.previousRect),
        currentRect: describeRect(source.currentRect),
      })),
    };
  });

  for (const type of ["paint", "largest-contentful-paint", "resource", "long-animation-frame"]) {
    observe(type, (entry) => ({ kind: type, entry: entry.toJSON() }));
  }

  const mutations = new MutationObserver((records) => {
    state.lastMutationAt = performance.now();
    state.mutations += records.length;
    if (state.firstMutationAt === null && document.readyState !== "loading") {
      state.firstMutationAt = state.lastMutationAt;
      push({
        kind: "hydration:first-mutation",
        target: describeNode((records[0]?.target ?? null) as Node | null, 4).join(" > "),
      });
    }
  });
  mutations.observe(document.documentElement ?? document, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const widthOf = (font: string, sample: string) => {
    if (!context) return 0;
    context.font = font;
    return context.measureText(sample).width;
  };
  const sampleOf = (probe: ProbeDefinition) =>
    probe.font?.sample ??
    document.querySelector(probe.selector)?.textContent?.trim().slice(0, 48) ??
    "";
  const familyApplied = (probe: ProbeDefinition) => {
    const { font } = probe;
    const sample = sampleOf(probe);
    if (!(font && sample)) return false;
    const face = `${font.weight} ${font.size}px "${config.family}"`;
    const delta = Math.abs(
      widthOf(`${face}, ${font.fallback}`, sample) -
        widthOf(`${font.weight} ${font.size}px ${font.fallback}`, sample),
    );
    return document.fonts.check(face, sample) && delta > config.fontWidthEpsilon;
  };
  const pendingFonts = () =>
    config.probes.filter(
      (probe) =>
        probe.font &&
        state.fontApplied[probe.id] === null &&
        document.querySelector(probe.selector) !== null,
    );
  const allFontsApplied = () =>
    pendingFonts().length === 0 || performance.now() > config.fontDeadlineMs;

  const snapshot = (phase: string) => {
    const rows = config.probes.map((probe) => {
      const element = document.querySelector(probe.selector);
      const computed = element ? getComputedStyle(element) : null;
      return {
        probeId: probe.id,
        phase,
        at: performance.now(),
        present: element !== null,
        rect: describeRect(element?.getBoundingClientRect()),
        scrollY: window.scrollY,
        text: element?.textContent?.trim().slice(0, 80) ?? null,
        styles: computed
          ? Object.fromEntries(
              config.styleProperties.map((property) => [
                property,
                String(Reflect.get(computed, property) ?? ""),
              ]),
            )
          : null,
      } satisfies ProbeSnapshot;
    });
    state.snapshots[phase] = rows;
    return rows;
  };

  const faceRows = (faces: readonly FontFace[]) =>
    Array.from(faces, (face) => ({
      family: face.family,
      weight: face.weight,
      style: face.style,
      unicodeRange: face.unicodeRange,
      status: face.status,
    }));
  document.fonts.addEventListener("loadingdone", (event) => {
    push({ kind: "fonts:loadingdone", faces: faceRows((event as FontFaceSetLoadEvent).fontfaces) });
  });
  document.fonts.addEventListener("loadingerror", (event) => {
    push({
      kind: "fonts:loadingerror",
      faces: faceRows((event as FontFaceSetLoadEvent).fontfaces),
    });
  });

  const remoteText = () =>
    document.querySelector(config.remoteSelector)?.textContent?.trim() ?? null;

  const markFonts = () => {
    for (const probe of pendingFonts()) {
      if (familyApplied(probe)) {
        state.fontApplied[probe.id] = performance.now();
        push({ kind: "font:applied", probeId: probe.id });
      }
    }
    if (!marks.fontsApplied && allFontsApplied()) {
      marks.fontsApplied = true;
      snapshot("fonts-applied");
    }
  };

  const markPhases = () => {
    if (!marks.fcp && performance.getEntriesByName("first-contentful-paint").length > 0) {
      marks.fcp = true;
      snapshot("fcp");
    }
    if (!marks.hydration && state.firstMutationAt !== null) {
      marks.hydration = true;
      snapshot("hydration-start");
    }
  };

  const markContent = () => {
    if (
      !marks.dither &&
      document.querySelector(config.ditherSelector)?.matches(config.ditherResolvedSelector)
    ) {
      marks.dither = true;
      push({ kind: "dither:resolved" });
    }
    const remote = remoteText();
    if (!marks.remote && initial.remote !== null && remote !== null && remote !== initial.remote) {
      marks.remote = true;
      push({ kind: "waitlist:count-resolved", text: remote });
    }
  };

  const schedule = () => {
    if (marks.fontsApplied && marks.dither && marks.remote) return;
    if (performance.now() > config.fontDeadlineMs) return;
    if (marks.fontsApplied && marks.dither) setTimeout(tick, 100);
    else requestAnimationFrame(tick);
  };

  const tick = () => {
    if (!marks.t0) {
      marks.t0 = true;
      initial.remote = remoteText();
      snapshot("t0");
    }
    markPhases();
    markFonts();
    markContent();
    schedule();
  };
  requestAnimationFrame(tick);

  Object.defineProperty(window, "__loadCapture", {
    configurable: true,
    value: { state, marks, snapshot, drain: () => state, allFontsApplied },
  });
};

import type { Attachment } from "svelte/attachments";
import type { Viewport } from "#geometry/types.ts";
import type { PassportRendererHandle } from "#render/types.ts";
import type {
  PassportCapture,
  PassportCountLine,
  PassportScene,
  PassportStorySource,
  PassportTheme,
  StoryMode,
} from "#types.ts";
import type { StoryCue } from "./types";
import { untrack } from "svelte";
import { MapController } from "#map/mapController.svelte.ts";
import { waitForPassportFonts } from "#render/fonts.ts";
import { createPassportRenderer, NO_MAP_HITS } from "#render/renderer.ts";
import { StoryController } from "#story/controller.svelte.ts";
import { createPanelTracker } from "./panelTracker";
import { STORY_CUES } from "./storyCue";
import { StoryDirector } from "./storyDirector.svelte";

export interface PassportStageOptions {
  readonly scene: PassportScene;
  readonly countLine: PassportCountLine;
  readonly source: PassportStorySource;
  readonly capture: PassportCapture;
  readonly reducedMotion: () => boolean;
  readonly theme: () => PassportTheme;
  readonly initialMode: StoryMode;
}

interface StageSlot {
  renderer: PassportRendererHandle | null;
  canvas: HTMLCanvasElement | null;
  viewport: Viewport | null;
  introPending: boolean;
  mapEntered: boolean;
}

export class PassportStageController {
  readonly scene: PassportScene;
  readonly story: StoryController;
  readonly map: MapController;
  readonly #countLine: PassportCountLine;
  readonly #reducedMotion: () => boolean;
  readonly #theme: () => PassportTheme;
  readonly #director: StoryDirector;
  readonly #slot: StageSlot;
  readonly #panel = createPanelTracker({
    canvas: () => this.#slot.canvas,
    onChange: () => this.redraw(),
  });

  constructor(options: PassportStageOptions) {
    this.scene = options.scene;
    this.#countLine = options.countLine;
    this.#reducedMotion = options.reducedMotion;
    this.#theme = options.theme;
    this.#slot = {
      renderer: null,
      canvas: null,
      viewport: null,
      introPending: options.initialMode === "map",
      mapEntered: false,
    };
    this.#director = new StoryDirector({
      scene: options.scene,
      reducedMotion: options.reducedMotion,
    });
    this.story = new StoryController({
      scene: options.scene,
      reducedMotion: options.reducedMotion,
      source: options.source,
      capture: options.capture,
      initialMode: options.initialMode,
      landedMs: () => this.#director.landedMs,
      requestFrame: () => this.redraw(),
    });
    this.map = new MapController({
      scene: options.scene,
      reducedMotion: options.reducedMotion,
      hits: () => this.#slot.renderer?.mapHits() ?? NO_MAP_HITS,
      requestFrame: () => this.redraw(),
      onBack: () => this.back(),
      capture: options.capture,
    });
  }

  get mode() {
    return this.story.mode;
  }

  get mapReady() {
    return this.#director.handedOff;
  }

  get coverShown() {
    return this.#director.coverShown;
  }

  canvas: Attachment<HTMLCanvasElement> = (canvas) => untrack(() => this.#mount(canvas));

  panel: Attachment<HTMLElement> = (element) => untrack(() => this.#panel.attach(element));

  explore = () => {
    if (this.story.mode !== "cover") return;

    this.story.explore();
    this.redraw();
  };

  back = () => {
    if (this.story.mode !== "map") return;

    const slot = this.#slot;

    this.map.clearFocus();

    if (this.#director.handedOff) this.#director.seed(this.map.view());

    slot.mapEntered = false;
    slot.introPending = false;
    this.story.backToCover();
    this.redraw();
  };

  stats = () => this.#slot.renderer?.stats() ?? null;

  redraw = () => this.#slot.renderer?.request();

  #mount(canvas: HTMLCanvasElement) {
    const slot = this.#slot;
    const renderer = createPassportRenderer({
      canvas,
      scene: this.scene,
      countLine: this.#countLine,
      frame: (nowMs, viewport, dtMs) => this.#frame(nowMs, viewport, dtMs),
      theme: this.#theme,
      isAnimating: () => this.#animating(),
      reducedMotion: this.#reducedMotion,
    });
    const fonts = waitForPassportFonts(canvas.ownerDocument.fonts);

    slot.renderer = renderer;
    slot.canvas = canvas;
    this.#panel.measure();
    void fonts.then(this.#ready, this.#ready);
    renderer.prepareMap();

    return () => {
      slot.renderer = null;
      slot.canvas = null;
      renderer.destroy();
      this.story.destroy();
      this.map.destroy();
    };
  }

  #ready = () => {
    const slot = this.#slot;

    slot.renderer?.prepareMapNow();
    this.story.start();

    if (!slot.introPending) return;

    slot.introPending = false;

    if (slot.renderer === null || this.story.mode !== "map") return;

    this.#handOff(slot.renderer.viewport(), true);
  };

  #handOff(viewport: Viewport, intro: boolean) {
    this.#director.handOff();
    this.#slot.mapEntered = true;
    this.map.resize(viewport);
    this.map.enter({ intro });
  }

  #inMap() {
    return this.#slot.mapEntered && this.story.mode === "map";
  }

  #animating() {
    if (this.#inMap()) return this.map.isAnimating();

    return this.story.playing || this.#director.isAnimating();
  }

  #cue(): StoryCue {
    const { mode, segment, index, elapsedMs } = this.story;

    if (mode === "map") return STORY_CUES.explore;
    if (segment === null) return STORY_CUES.cover;

    return { mode: "story", index, segment, elapsedMs };
  }

  #frame(nowMs: number, viewport: Viewport, dtMs: number) {
    const slot = this.#slot;
    const resized =
      slot.viewport?.width !== viewport.width || slot.viewport?.height !== viewport.height;

    slot.viewport = viewport;

    if (resized) this.#panel.measure();

    if (this.#inMap()) {
      if (resized) this.map.resize(viewport);

      return this.map.step(nowMs, dtMs, viewport);
    }

    const frame = this.#director.step({
      nowMs,
      dtMs,
      viewport,
      cue: this.#cue(),
      panel: this.#panel.box(),
    });

    if (this.story.mode === "map" && this.#director.settled && !slot.introPending) {
      this.#handOff(viewport, false);
    }

    return frame;
  }
}

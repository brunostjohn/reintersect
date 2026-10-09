import type { MapOverlayKind } from "#render/frame.ts";
import type { StorySegmentKind } from "#story/types.ts";
import type { PassportScene } from "#types.ts";
import { Record } from "effect";
import { easeInOutCubic, lerp } from "#render/map/curves.ts";

export type LookKind = StorySegmentKind | "cover" | "explore";

interface LookAlphas {
  readonly ringLabelAlpha: number;
  readonly labelAlpha: number;
  readonly hudAlpha: number;
  readonly faceNameAlpha: number;
}

interface LookSpec extends LookAlphas {
  readonly ringEmphasis: Float32Array;
}

interface MixSpecOptions {
  readonly from: LookSpec;
  readonly to: LookSpec;
  readonly t: number;
}

interface LookStepOptions {
  readonly dtMs: number;
  readonly overlay: MapOverlayKind | null;
  readonly elapsedMs: number;
  readonly reduced: boolean;
}

const SPEC_MS = 520;

const OVERLAY_TAU_MS = 160;

const OVERLAY_VISIBLE = 0.005;

const OVERLAY_KINDS: readonly MapOverlayKind[] = ["people", "territory", "decisions"];

const LOOK_ALPHAS: Readonly<Record<LookKind, LookAlphas>> = {
  time_lapse: { ringLabelAlpha: 1, labelAlpha: 0.85, hudAlpha: 0, faceNameAlpha: 1 },
  people: { ringLabelAlpha: 1, labelAlpha: 0, hudAlpha: 0, faceNameAlpha: 0 },
  territory: { ringLabelAlpha: 1, labelAlpha: 0.55, hudAlpha: 0, faceNameAlpha: 1 },
  decisions: { ringLabelAlpha: 0, labelAlpha: 0.2, hudAlpha: 0, faceNameAlpha: 1 },
  cover: { ringLabelAlpha: 1, labelAlpha: 1, hudAlpha: 0, faceNameAlpha: 0 },
  explore: { ringLabelAlpha: 1, labelAlpha: 1, hudAlpha: 1, faceNameAlpha: 1 },
};

const RING_EMPHASIS: Readonly<Record<Exclude<LookKind, "territory">, number>> = {
  time_lapse: 1,
  people: 0.3,
  decisions: 0.2,
  cover: 1,
  explore: 1,
};

const TERRITORY_EMPHASIS = { chosen: 1, other: 0.22 };

const emphasisOf = (scene: PassportScene, kind: LookKind) => {
  const chosen = new Set(scene.chapters.territory?.ids);

  return Float32Array.from(scene.world.territories, ({ id }) => {
    if (kind !== "territory") return RING_EMPHASIS[kind];

    return chosen.has(id) ? TERRITORY_EMPHASIS.chosen : TERRITORY_EMPHASIS.other;
  });
};

const lookSpecs = (scene: PassportScene) =>
  Record.map(LOOK_ALPHAS, (alphas, kind) => ({
    ...alphas,
    ringEmphasis: emphasisOf(scene, kind),
  }));

const mixSpec = ({ from, to, t }: MixSpecOptions) => ({
  ringEmphasis: Float32Array.from(from.ringEmphasis, (value, slot) =>
    lerp({ from: value, to: to.ringEmphasis[slot], t }),
  ),
  ringLabelAlpha: lerp({ from: from.ringLabelAlpha, to: to.ringLabelAlpha, t }),
  labelAlpha: lerp({ from: from.labelAlpha, to: to.labelAlpha, t }),
  hudAlpha: lerp({ from: from.hudAlpha, to: to.hudAlpha, t }),
  faceNameAlpha: lerp({ from: from.faceNameAlpha, to: to.faceNameAlpha, t }),
});

export class StoryLook {
  readonly #specs: Readonly<Record<LookKind, LookSpec>>;
  readonly #emphasis: Float32Array;
  readonly #alpha: Record<MapOverlayKind, number> = { people: 0, territory: 0, decisions: 0 };
  readonly #elapsedMs: Record<MapOverlayKind, number> = { people: 0, territory: 0, decisions: 0 };
  #from: LookSpec;
  #to: LookSpec;
  #progress = 1;
  #overlay: MapOverlayKind | null = null;

  constructor(scene: PassportScene) {
    this.#specs = lookSpecs(scene);
    this.#emphasis = new Float32Array(scene.world.territories.length);
    this.#from = this.#specs.explore;
    this.#to = this.#specs.explore;
  }

  get settling() {
    return (
      this.#progress < 1 ||
      OVERLAY_KINDS.some((kind) => Math.abs(this.#want(kind) - this.#alpha[kind]) > OVERLAY_VISIBLE)
    );
  }

  set(kind: LookKind, snap: boolean) {
    this.#from =
      this.#progress >= 1
        ? this.#to
        : mixSpec({ from: this.#from, to: this.#to, t: easeInOutCubic(this.#progress) });
    this.#to = this.#specs[kind];
    this.#progress = snap ? 1 : 0;
  }

  step({ dtMs, overlay, elapsedMs, reduced }: LookStepOptions) {
    const approach = reduced ? 1 : 1 - Math.exp(-dtMs / OVERLAY_TAU_MS);

    this.#progress = Math.min(1, this.#progress + dtMs / SPEC_MS);
    this.#overlay = overlay;

    for (const kind of OVERLAY_KINDS) {
      this.#alpha[kind] += (this.#want(kind) - this.#alpha[kind]) * approach;

      if (kind === overlay) this.#elapsedMs[kind] = elapsedMs;
    }
  }

  look(offsetX: number, offsetY: number) {
    const t = easeInOutCubic(this.#progress);
    const from = this.#from;
    const to = this.#to;

    for (const slot of this.#emphasis.keys()) {
      this.#emphasis[slot] = lerp({ from: from.ringEmphasis[slot], to: to.ringEmphasis[slot], t });
    }

    return {
      offsetX,
      offsetY,
      ringEmphasis: this.#emphasis,
      ringLabelAlpha: lerp({ from: from.ringLabelAlpha, to: to.ringLabelAlpha, t }),
      labelAlpha: lerp({ from: from.labelAlpha, to: to.labelAlpha, t }),
      hudAlpha: lerp({ from: from.hudAlpha, to: to.hudAlpha, t }),
      faceNameAlpha: lerp({ from: from.faceNameAlpha, to: to.faceNameAlpha, t }),
      overlays: OVERLAY_KINDS.filter((kind) => this.#alpha[kind] > OVERLAY_VISIBLE).map((kind) => ({
        kind,
        alpha: this.#alpha[kind],
        elapsedMs: this.#elapsedMs[kind],
      })),
    };
  }

  #want(kind: MapOverlayKind) {
    return kind === this.#overlay ? 1 : 0;
  }
}

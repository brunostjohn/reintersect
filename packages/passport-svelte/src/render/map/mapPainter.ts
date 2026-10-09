import type { MapFrame, MapHits, MapTerritoryHit } from "#render/frame.ts";
import type { Terrain } from "#terrain/types.ts";
import type { PassportCountLine, PassportScene, PassportTheme } from "#types.ts";
import type {
  FaceSource,
  MapPaint,
  MapPaintEnv,
  MapVisibleNode,
  PaintSurfaceFactory,
  TerrainPaths,
} from "./types";
import { INTRO_END_MS, INTRO_TAIL_MS } from "#model/intro.ts";
import { buildTerrain } from "#terrain/buildTerrain.ts";
import { drawConnections } from "./connections";
import { EASE_OUT, easeOutCubic, smoothstep } from "./curves";
import { createFaceSource, drawFace } from "./face";
import { drawFocusLinks, drawFocusRing, focusLabelDim } from "./focusPass";
import { drawHud, hudProgress } from "./hud";
import { createKeyedRuns } from "./keyedRuns";
import { createLabelSprites } from "./labelSprites";
import { createLabelStore } from "./labelStore";
import { createLod } from "./lod";
import { drawNodes } from "./nodesPass";
import { cachedTextWidth, createLabelCadence, documentSurfaces, mapPaintOf } from "./paintContext";
import { drawRing, RING_RADIUS, ringCounts, ringOnScreen } from "./ring";
import { drawRingLabels } from "./ringLabels";
import { createRingSprites } from "./ringSprites";
import { createStoryOverlays } from "./storyOverlays";
import { faceNameBlockers, selectTerrainLabels } from "./terrainLabels";
import { createTerrainPaths, drawTerrain } from "./terrainPass";

const LABEL_FADE_IN_MS = 260;

const LABEL_FADE_OUT_MS = 120;

const MIN_BLUR = 0.01;

const BLUR_PX = 16;

const MIN_GUARD = 0.5;

const GUARD_ZOOM_INSET_PX = 15;

const GUARD_INSET_PX = 4;

interface PreparedTerrain {
  readonly terrain: Terrain;
  readonly paths: TerrainPaths;
}

interface ThemedFace {
  readonly theme: PassportTheme;
  readonly source: FaceSource;
}

interface PainterSlot {
  prepared: PreparedTerrain | null;
  visible: readonly MapVisibleNode[];
  face: ThemedFace | null;
  envKey: string;
  territories: readonly MapTerritoryHit[];
  hits: MapHits;
  busy: boolean;
}

interface MapPainterOptions {
  readonly ctx: CanvasRenderingContext2D;
  readonly scene: PassportScene;
  readonly countLine: PassportCountLine;
  readonly measure: (text: string, font: string) => number;
  readonly onReady: () => void;
  readonly createSurface?: PaintSurfaceFactory;
}

export const createMapPainter = ({
  ctx,
  scene,
  countLine,
  measure,
  onReady,
  createSurface = documentSurfaces(ctx),
}: MapPainterOptions) => {
  const textWidth = cachedTextWidth(measure);
  const lod = createLod(scene);
  const runs = createKeyedRuns();
  const visibleAt = new Int32Array(scene.count).fill(-1);
  const ringSprites = createRingSprites({ createSurface });
  const labelSprites = createLabelSprites({ createSurface });
  const labels = createLabelStore({
    depth: true,
    fadeInMs: LABEL_FADE_IN_MS,
    fadeOutMs: LABEL_FADE_OUT_MS,
    sprites: labelSprites,
    nodeAnchor: (index) => (visibleAt[index] < 0 ? undefined : slot.visible[visibleAt[index]]),
  });
  const cadence = createLabelCadence();
  const overlays = createStoryOverlays({ scene, sprites: labelSprites, onReady, createSurface });
  const slot: PainterSlot = {
    prepared: null,
    visible: [],
    face: null,
    envKey: "",
    territories: [],
    hits: { nodes: [], territories: [] },
    busy: false,
  };

  const prepare = () => {
    if (slot.prepared !== null) return slot.prepared;

    const terrain = buildTerrain(scene);

    lod.prepare();
    slot.prepared = { terrain, paths: createTerrainPaths(terrain) };

    return slot.prepared;
  };

  const syncEnv = ({ theme, viewport, dpr }: MapPaintEnv) => {
    const envKey = `${theme}|${viewport.width}|${viewport.height}|${dpr}`;

    if (envKey === slot.envKey) return;

    slot.envKey = envKey;
    labels.clear();
    labelSprites.clear();
    ringSprites.clear();
    cadence.markDirty();

    if (slot.face?.theme === theme) return;

    slot.face?.source.destroy();
    slot.face = null;
  };

  const faceOf = (paint: MapPaint, theme: PassportTheme) => {
    slot.face ??= {
      theme,
      source: createFaceSource({
        avatar: scene.bearer.avatar,
        memberId: scene.bearer.memberId,
        name: scene.bearer.name,
        theme: paint.theme,
        onReady,
        createSurface,
      }),
    };

    return slot.face.source;
  };

  const paintFrame = (frame: MapFrame, env: MapPaintEnv) => {
    syncEnv(env);

    const { terrain, paths } = prepare();
    const paint = mapPaintOf({ ctx, scene, frame, env, textWidth, createSurface });
    const face = faceOf(paint, env.theme);
    const selecting = cadence.select(frame);
    const { look } = frame;
    const { z } = frame.view;
    const t = frame.introMs;
    const counts = ringCounts(scene, t);
    const labelsOut = smoothstep({ from: 1.03, to: 1.32, x: z });
    const blur = smoothstep({ from: 1.22, to: 2.5, x: z });
    const ringAlpha = 1 - smoothstep({ from: 1.7, to: 2.9, x: z });

    labels.beginFrame();
    ctx.fillStyle = paint.theme.ground;
    ctx.fillRect(0, 0, env.viewport.width, env.viewport.height);

    const ringShown = ringOnScreen(paint);
    const depth =
      ringShown &&
      blur > MIN_BLUR &&
      t >= INTRO_END_MS &&
      ringSprites.draw(paint, {
        softAlpha: ringAlpha,
        sharpAlpha: 1 - smoothstep({ from: 7, to: 11, x: z }),
        blurPx: BLUR_PX * blur,
      });

    if (ringShown && !depth) {
      drawRing(paint, { counts, alpha: ringAlpha, sweep: EASE_OUT((t - 200) / 900) });
    }

    const guarded = 1 - smoothstep({ from: 1.1, to: 1.35, x: z }) > MIN_GUARD;
    const guard = guarded
      ? {
          cx: paint.sx(0),
          cy: paint.sy(0),
          r: RING_RADIUS * paint.scale - GUARD_ZOOM_INSET_PX * z - GUARD_INSET_PX,
        }
      : null;
    const { x, y } = scene.world;
    const lodFrame = lod.step(paint);

    drawConnections(paint, {
      target: (node) => ({ x: paint.sx(x[node]), y: paint.sy(y[node]) }),
      lod: lodFrame,
      runs,
    });
    drawTerrain(paint, paths);

    for (const { index } of slot.visible) visibleAt[index] = -1;

    const visible = drawNodes(paint, { lod: lodFrame, runs });

    for (const [at, { index }] of visible.entries()) visibleAt[index] = at;

    slot.visible = visible;

    selectTerrainLabels(paint, {
      store: labels,
      terrain,
      visible,
      ringBoxes: slot.territories,
      guard,
      faceBlockers: faceNameBlockers(paint),
      selecting,
    });

    const labelsSettling = labels.update(paint);
    const focusDim = focusLabelDim(scene, frame.focus);

    labels.draw(paint, (anchorKey) => look.labelAlpha * focusDim(anchorKey));

    const linksSettling = drawFocusLinks(paint, { visible, sprites: labelSprites });

    drawFocusRing(paint, { visible, sprites: labelSprites });
    overlays.draw(paint);
    drawFace(paint, { image: face.image(), name: scene.bearer.name });
    slot.territories = drawRingLabels(paint, {
      alpha: (1 - labelsOut) * easeOutCubic((t - 900) / 600),
      counts,
      countLine,
    });
    drawHud(paint, {
      alpha: easeOutCubic((t - 500) / 400) * (1 - labelsOut) * look.hudAlpha,
      ...hudProgress(scene, t),
      countLine,
    });

    const building = ringSprites.pump(paint);

    slot.hits = { nodes: visible, territories: slot.territories };
    slot.busy = labelsSettling || linksSettling || building || t < INTRO_END_MS + INTRO_TAIL_MS;
  };

  return {
    paint: paintFrame,
    hits: () => slot.hits,
    busy: () => slot.busy || cadence.pending(),
    prepare,
    destroy: () => {
      overlays.destroy();
      slot.face?.source.destroy();
      slot.face = null;
      labels.clear();
      labelSprites.clear();
      ringSprites.clear();
    },
  };
};

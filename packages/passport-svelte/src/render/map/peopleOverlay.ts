import type { MapOverlayFrame } from "#render/frame.ts";
import type { PassportScene, ScenePerson } from "#types.ts";
import type { LabelSprites, MapPaint, PaintSurfaceFactory } from "./types";
import { Array, Option } from "effect";
import { BAND_SELF, TAU } from "#model/constants.ts";
import { mapFont } from "#render/theme.ts";
import { PERSON_LAND_MS, personAppearMs, STORY_PEOPLE_LISTED } from "#story/timing.ts";
import { EASE_OUT, lerp } from "./curves";
import { createPeopleFaces } from "./peopleFaces";
import { curve, veil } from "./storyVeil";

const VEIL_ALPHA = 0.74;

const APPEAR_SPAN_MS = 560;

const LAND_SPAN_MS = 380;

const MARKER_FROM_R = 10;

const MARKER_TO_R = 17;

const LAND_FROM_SCALE = 0.6;

const LINK_ALPHA = 0.85;

const LINK_WIDTH_PX = 1.75;

const LINK_GAP_PX = 4;

const RING_GAP_PX = 1;

const RING_WIDTH_PX = 2;

const NAME_GAP_PX = 8;

const NAME_FLIP_PX = 150;

const NAME_H = 15;

const NAME_FONT = mapFont(600, 13);

interface PeopleMarker {
  readonly rank: number;
  readonly node: number;
  readonly person: ScenePerson;
}

interface MarkerDraw {
  readonly marker: PeopleMarker;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly alpha: number;
  readonly land: number;
}

interface PeopleOverlayOptions {
  readonly scene: PassportScene;
  readonly sprites: LabelSprites;
  readonly onReady: () => void;
  readonly createSurface: PaintSurfaceFactory;
}

export const createPeopleOverlay = ({
  scene,
  sprites,
  onReady,
  createSurface,
}: PeopleOverlayOptions) => {
  const listed = (scene.chapters.people?.people ?? []).slice(0, STORY_PEOPLE_LISTED);
  const markers = Array.filterMap(listed, (person, rank) =>
    person.node !== null && scene.band[person.node] !== BAND_SELF
      ? Option.some({ rank, node: person.node, person })
      : Option.none(),
  );
  const faces = createPeopleFaces({
    people: markers.map(({ person }) => person),
    onReady,
    createSurface,
  });

  const drawName = (paint: MapPaint, { marker, x, y, r }: MarkerDraw) => {
    const sprite = sprites.get(paint, {
      text: marker.person.name,
      font: NAME_FONT,
      color: paint.theme.fg,
      h: NAME_H,
    });

    if (sprite === null) return;

    const width = sprite.width - sprite.pad * 2;
    const x0 =
      x < paint.viewport.width - NAME_FLIP_PX ? x + r + NAME_GAP_PX : x - r - NAME_GAP_PX - width;

    paint.ctx.drawImage(
      sprite.image,
      x0 - sprite.pad,
      y - NAME_H / 2 - sprite.pad,
      sprite.width,
      sprite.height,
    );
  };

  const drawMarker = (paint: MapPaint, placed: MarkerDraw) => {
    const { ctx, theme } = paint;
    const { marker, x, y, r, alpha, land } = placed;
    const rr = r * lerp({ from: LAND_FROM_SCALE, to: 1, t: land });
    const image = faces.image(marker.person.memberId);

    ctx.globalAlpha = alpha * land;

    if (image !== null) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, TAU);
      ctx.clip();
      ctx.drawImage(image, x - rr, y - rr, rr * 2, rr * 2);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(x, y, rr + RING_GAP_PX, 0, TAU);
    ctx.lineWidth = RING_WIDTH_PX;
    ctx.strokeStyle = theme.yours;
    ctx.stroke();
    drawName(paint, placed);
  };

  const draw = (paint: MapPaint, { alpha, elapsedMs }: MapOverlayFrame) => {
    const { ctx, theme } = paint;
    const fx = paint.sx(0);
    const fy = paint.sy(0);
    const reach = paint.faceR + LINK_GAP_PX;

    veil(paint, { alpha: VEIL_ALPHA * alpha });
    ctx.lineCap = "round";

    for (const marker of markers) {
      const appearMs = personAppearMs(marker.rank);
      const appear = EASE_OUT((elapsedMs - appearMs) / APPEAR_SPAN_MS);

      if (appear <= 0) continue;

      const x = paint.sx(scene.world.x[marker.node]);
      const y = paint.sy(scene.world.y[marker.node]);
      const r = lerp({ from: MARKER_FROM_R, to: MARKER_TO_R, t: appear });
      const length = Math.hypot(x - fx, y - fy) || 1;
      const ux = (x - fx) / length;
      const uy = (y - fy) / length;

      ctx.globalAlpha = alpha * LINK_ALPHA;
      ctx.strokeStyle = theme.yours;
      ctx.lineWidth = LINK_WIDTH_PX;
      curve(ctx, {
        x0: fx + ux * reach,
        y0: fy + uy * reach,
        x2: x - ux * (r + LINK_GAP_PX),
        y2: y - uy * (r + LINK_GAP_PX),
        grow: appear,
      });

      const land = EASE_OUT((elapsedMs - appearMs - PERSON_LAND_MS) / LAND_SPAN_MS);

      if (land > 0) drawMarker(paint, { marker, x, y, r, alpha, land });
    }

    ctx.globalAlpha = 1;
  };

  return { draw, destroy: faces.destroy };
};

import type { LabelSprite, LabelSprites, MapPaint, PaintSurfaceFactory } from "./types";

const SPRITE_PAD_PX = 7;

const HALO_BLUR_PX = 5;

const CACHE_LIMIT = 1500;

interface LabelSpritesOptions {
  readonly createSurface: PaintSurfaceFactory;
}

export const createLabelSprites = ({ createSurface }: LabelSpritesOptions): LabelSprites => {
  const cache = new Map<string, LabelSprite>();

  const get: LabelSprites["get"] = (paint: MapPaint, { text, font, color, h }) => {
    if (text.length === 0) return null;

    const { dpr, theme } = paint;
    const key = `${theme.ground}|${dpr}|${font}|${color}|${text}`;
    const known = cache.get(key);

    if (known !== undefined) return known;

    const width = paint.textWidth(text, font);
    const surface = createSurface(
      Math.ceil((width + SPRITE_PAD_PX * 2) * dpr),
      Math.ceil((h + SPRITE_PAD_PX * 2) * dpr),
    );

    if (surface === null) return null;

    const { canvas, ctx } = surface;
    const baseline = SPRITE_PAD_PX + h / 2;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = font;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.shadowColor = theme.ground;
    ctx.shadowBlur = HALO_BLUR_PX * dpr;
    ctx.fillStyle = theme.ground;
    ctx.fillText(text, SPRITE_PAD_PX, baseline);
    ctx.fillText(text, SPRITE_PAD_PX, baseline);
    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
    ctx.fillStyle = color;
    ctx.fillText(text, SPRITE_PAD_PX, baseline);

    const sprite = {
      image: canvas,
      width: canvas.width / dpr,
      height: canvas.height / dpr,
      pad: SPRITE_PAD_PX,
    };

    if (cache.size > CACHE_LIMIT) cache.clear();

    cache.set(key, sprite);

    return sprite;
  };

  return { get, clear: () => cache.clear() };
};

import type { MapTheme } from "#render/theme.ts";
import type { LoadedImage } from "#render/types.ts";
import type { SceneAvatar } from "#types.ts";
import type { MapPaint, PaintSurface, PaintSurfaceFactory } from "./types";
import { Either } from "effect";
import { TAU } from "#model/constants.ts";
import { mapFont } from "#render/theme.ts";
import { AVATAR_GREY, AVATAR_PAPER, avatarSource } from "./avatar";
import { EASE_OUT, lerp, smoothstep } from "./curves";
import { facehashImage } from "./facehashImage";

const FACE_SIZE_PX = 256;

const TRITONE_FLOOR = 0.06;

const TRITONE_RANGE = 0.8;

const RGB_CHANNELS = [0, 1, 2] as const;

const PIXEL_STRIDE = 4;

const FACE_ENTER_MS = 420;

const FACE_FADE_MS = 300;

const FACE_FROM_SCALE = 0.92;

const FACE_RING_PX = 3;

const FACE_ON_SCREEN_PAD_PX = 40;

const NAME_FROM_MS = 150;

const NAME_SPAN_MS = 300;

const NAME_GAP_PX = 20;

const NAME_RISE_PX = 6;

const NAME_HALO_PX = 5;

const NAME_FONT = mapFont(700, 18);

type LoadFaceImage = (url: string, cors: boolean) => Promise<LoadedImage>;

type LoadFacehash = (memberId: string, name: string) => Promise<LoadedImage>;

interface FaceSlot {
  image: CanvasImageSource | null;
  destroyed: boolean;
}

interface PortraitOptions {
  readonly surface: PaintSurface;
  readonly loaded: LoadedImage;
  readonly theme: MapTheme;
}

interface CoverOptions {
  readonly ctx: CanvasRenderingContext2D;
  readonly loaded: LoadedImage;
  readonly size: number;
}

export const loadFaceImage: LoadFaceImage = (url, cors) =>
  Promise.resolve().then(() => {
    const image = new Image();

    image.crossOrigin = cors ? "anonymous" : null;
    image.decoding = "async";
    image.src = url;

    return image
      .decode()
      .then(() => ({ image, width: image.naturalWidth, height: image.naturalHeight }));
  });

export const coverImage = ({ ctx, loaded, size }: CoverOptions) => {
  const cover = size / Math.max(1, Math.min(loaded.width, loaded.height));
  const width = loaded.width * cover;
  const height = loaded.height * cover;

  ctx.drawImage(loaded.image, (size - width) / 2, (size - height) / 2, width, height);
};

const channelsOf = (hex: string) =>
  RGB_CHANNELS.map((channel) => Number.parseInt(hex.slice(1 + 2 * channel, 3 + 2 * channel), 16));

const tritone = (pixels: Uint8ClampedArray, stops: MapTheme["faceStops"]) => {
  const colours = stops.map(channelsOf);
  const spans = colours.length - 1;

  for (const offset of pixels.keys()) {
    if (offset % PIXEL_STRIDE !== 0) continue;

    const luminance =
      (0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2]) / 255;
    const position =
      smoothstep({ from: 0, to: 1, x: (luminance - TRITONE_FLOOR) / TRITONE_RANGE }) * spans;
    const stop = Math.min(spans - 1, Math.floor(position));
    const mix = position - stop;

    for (const channel of RGB_CHANNELS) {
      pixels[offset + channel] = lerp({
        from: colours[stop][channel],
        to: colours[stop + 1][channel],
        t: mix,
      });
    }
  }
};

const paintPortrait = ({ surface: { ctx }, loaded }: PortraitOptions) => {
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = AVATAR_PAPER;
  ctx.fillRect(0, 0, FACE_SIZE_PX, FACE_SIZE_PX);
  coverImage({ ctx, loaded, size: FACE_SIZE_PX });
};

const tintDuotone = ({ surface: { canvas, ctx }, theme }: PortraitOptions) => {
  ctx.globalCompositeOperation = "saturation";
  ctx.fillStyle = AVATAR_GREY;
  ctx.fillRect(0, 0, FACE_SIZE_PX, FACE_SIZE_PX);
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = theme.yours;
  ctx.fillRect(0, 0, FACE_SIZE_PX, FACE_SIZE_PX);
  ctx.globalCompositeOperation = "source-over";

  return canvas;
};

const paintTritone = (options: PortraitOptions) => {
  const { canvas, ctx } = options.surface;

  paintPortrait(options);

  return Either.try(() => ctx.getImageData(0, 0, FACE_SIZE_PX, FACE_SIZE_PX)).pipe(
    Either.match({
      onLeft: () => tintDuotone(options),
      onRight: (pixels) => {
        tritone(pixels.data, options.theme.faceStops);
        ctx.putImageData(pixels, 0, 0);

        return canvas;
      },
    }),
  );
};

const paintDuotone = (options: PortraitOptions) => {
  paintPortrait(options);

  return tintDuotone(options);
};

const paintFacehash = (options: PortraitOptions) => {
  paintPortrait(options);

  return options.surface.canvas;
};

interface FaceSourceOptions {
  readonly avatar: SceneAvatar | null;
  readonly memberId: string;
  readonly name: string;
  readonly theme: MapTheme;
  readonly onReady: () => void;
  readonly createSurface: PaintSurfaceFactory;
  readonly loadImage?: LoadFaceImage;
  readonly loadFacehash?: LoadFacehash;
}

export const createFaceSource = ({
  avatar,
  memberId,
  name,
  theme,
  onReady,
  createSurface,
  loadImage = loadFaceImage,
  loadFacehash = facehashImage,
}: FaceSourceOptions) => {
  const slot: FaceSlot = { image: null, destroyed: false };

  const settle = (paint: (surface: PaintSurface) => CanvasImageSource) => {
    if (slot.destroyed) return;

    const surface = createSurface(FACE_SIZE_PX, FACE_SIZE_PX);

    if (surface === null) return;

    slot.image = paint(surface);
    onReady();
  };

  const settleFacehash = () =>
    loadFacehash(memberId, name).then(
      (loaded) => settle((surface) => paintFacehash({ surface, loaded, theme })),
      () => undefined,
    );

  if (avatar === null) {
    void settleFacehash();
  } else {
    const url = avatarSource(avatar, FACE_SIZE_PX);

    void loadImage(url, true).then(
      (loaded) => settle((surface) => paintTritone({ surface, loaded, theme })),
      () =>
        loadImage(url, false).then(
          (loaded) => settle((surface) => paintDuotone({ surface, loaded, theme })),
          settleFacehash,
        ),
    );
  }

  return {
    image: () => slot.image,
    destroy: () => {
      slot.destroyed = true;
      slot.image = null;
    },
  };
};

interface DrawFaceOptions {
  readonly image: CanvasImageSource | null;
  readonly name: string;
}

export const drawFace = (paint: MapPaint, { image, name }: DrawFaceOptions) => {
  const { ctx, theme, frame, faceR, viewport } = paint;
  const cx = paint.sx(0);
  const cy = paint.sy(0);
  const reach = faceR + FACE_ON_SCREEN_PAD_PX;

  if (cx <= -reach || cy <= -reach) return;
  if (cx >= viewport.width + reach || cy >= viewport.height + reach) return;

  const t = frame.introMs;
  const r = faceR * lerp({ from: FACE_FROM_SCALE, to: 1, t: EASE_OUT(t / FACE_ENTER_MS) });
  const nameIn = EASE_OUT((t - NAME_FROM_MS) / NAME_SPAN_MS);
  const nameY = cy + faceR + NAME_GAP_PX + NAME_RISE_PX * (1 - nameIn);

  ctx.globalAlpha = EASE_OUT(t / FACE_FADE_MS);

  if (image !== null) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.clip();
    ctx.drawImage(image, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.lineWidth = FACE_RING_PX;
  ctx.strokeStyle = theme.yours;
  ctx.stroke();

  ctx.globalAlpha = nameIn * frame.look.faceNameAlpha;
  ctx.font = NAME_FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = NAME_HALO_PX;
  ctx.strokeStyle = theme.ground;
  ctx.strokeText(name, cx, nameY);
  ctx.fillStyle = theme.fg;
  ctx.fillText(name, cx, nameY);
  ctx.globalAlpha = 1;
};

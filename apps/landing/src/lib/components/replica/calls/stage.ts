import type { CallTileDisplay } from "$lib/components/replica/types";
import type { PersonId } from "$lib/story/types";

interface StageViewport {
  width: number;
  height: number;
}

interface GridShapeOptions {
  count: number;
  viewport: StageViewport;
}

interface TileAreaOptions extends GridShapeOptions {
  cols: number;
}

interface StageViewportOptions {
  compact: boolean;
  panel: boolean;
}

interface TileStyleOptions extends StageViewportOptions {
  count: number;
  viewport: StageViewport;
}

const TILE_ASPECT = 16 / 9;

const TILE_GAP_PX = 8;

export const PANEL_WIDTH_PX = 320;

const DESKTOP_STAGE_HEIGHT_PX = 650;

const DESKTOP_STAGE_WIDTH_PX = 967;

const pad = (value: number) => value.toString().padStart(2, "0");

export const formatCallClock = (elapsedMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
};

const tileArea = ({ count, viewport, cols }: TileAreaOptions) => {
  const rows = Math.ceil(count / cols);
  const width = viewport.width / cols;
  const height = viewport.height / rows;
  const fittedWidth = Math.min(width, height * TILE_ASPECT);

  return fittedWidth * (fittedWidth / TILE_ASPECT);
};

const gridShape = ({ count, viewport }: GridShapeOptions) => {
  const total = Math.max(count, 1);
  if (viewport.width <= 0 || viewport.height <= 0) {
    const cols = Math.ceil(Math.sqrt(total));

    return { cols, rows: Math.ceil(total / cols) };
  }

  const candidates = Array.from({ length: total }, (_, index) => index + 1);
  const cols = candidates.reduce((best, candidate) =>
    tileArea({ count: total, viewport, cols: candidate }) >=
    tileArea({ count: total, viewport, cols: best })
      ? candidate
      : best,
  );

  return { cols, rows: Math.ceil(total / cols) };
};

const stageViewport = ({ panel }: StageViewportOptions) => ({
  width: panel ? DESKTOP_STAGE_WIDTH_PX - PANEL_WIDTH_PX - 1 : DESKTOP_STAGE_WIDTH_PX,
  height: DESKTOP_STAGE_HEIGHT_PX,
});

export const tileStyle = (options: TileStyleOptions) => {
  const viewport = options.compact ? options.viewport : stageViewport(options);
  const { cols, rows } = gridShape({ count: options.count, viewport });
  const colGaps = (cols - 1) * TILE_GAP_PX + 1;
  const rowGaps = (rows - 1) * TILE_GAP_PX + 1;

  return `width: min(calc((100cqw - ${colGaps}px) / ${cols}), calc((100cqh - ${rowGaps}px) / ${rows} * 16 / 9))`;
};

export const stageOrder = (tiles: readonly CallTileDisplay[], viewer: PersonId) => [
  ...tiles.filter((tile) => tile.person !== viewer),
  ...tiles.filter((tile) => tile.person === viewer),
];

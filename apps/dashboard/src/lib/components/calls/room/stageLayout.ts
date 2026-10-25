import type { CallParticipantView } from "$lib/components/calls/types";
import type { CallScreenShare } from "./types";

export const STAGE_PAGE_SIZE = 12;

export const FILMSTRIP_SIZE = 6;

const TILE_ASPECT = 16 / 9;

export interface StageViewport {
  readonly width: number;
  readonly height: number;
}

export interface StageLayout {
  readonly mode: "grid" | "spotlight";
  readonly tiles: readonly CallParticipantView[];
  readonly filmstrip: readonly CallParticipantView[];
  readonly overflowCount: number;
  readonly cols: number;
  readonly rows: number;
  readonly pageCount: number;
  readonly page: number;
}

export interface ComputeStageLayoutOptions {
  readonly participants: readonly CallParticipantView[];
  readonly screenShare: CallScreenShare | null;
  readonly pinnedIdentity: string | null;
  readonly localIdentity: string | null;
  readonly page: number;
  readonly pageSize?: number;
  readonly viewport: StageViewport;
}

interface GridShapeOptions {
  readonly count: number;
  readonly viewport: StageViewport;
}

interface TileAreaOptions extends GridShapeOptions {
  readonly cols: number;
}

const tileArea = (options: TileAreaOptions) => {
  const rows = Math.ceil(options.count / options.cols);
  const width = options.viewport.width / options.cols;
  const height = options.viewport.height / rows;
  const fittedWidth = Math.min(width, height * TILE_ASPECT);

  return fittedWidth * (fittedWidth / TILE_ASPECT);
};

export const computeGridShape = (options: GridShapeOptions) => {
  const count = Math.max(options.count, 1);

  if (options.viewport.width <= 0 || options.viewport.height <= 0) {
    const cols = Math.ceil(Math.sqrt(count));

    return { cols, rows: Math.ceil(count / cols) };
  }

  const candidates = Array.from({ length: count }, (_, index) => index + 1);
  const cols = candidates.reduce((best, candidate) =>
    tileArea({ count, viewport: options.viewport, cols: candidate }) >=
    tileArea({ count, viewport: options.viewport, cols: best })
      ? candidate
      : best,
  );

  return { cols, rows: Math.ceil(count / cols) };
};

const orderForStage = (options: ComputeStageLayoutOptions) => {
  const { participants, pinnedIdentity, localIdentity } = options;
  const pinned = participants.filter(({ identity }) => identity === pinnedIdentity);
  const local = participants.filter(
    ({ identity, isLocal }) =>
      identity !== pinnedIdentity && (isLocal || identity === localIdentity),
  );
  const rest = participants.filter(
    (participant) => !(pinned.includes(participant) || local.includes(participant)),
  );

  return { pinned, rest, local, ordered: [...pinned, ...rest, ...local] };
};

interface PromoteSpeakerOptions {
  readonly onPage: readonly CallParticipantView[];
  readonly offPage: readonly CallParticipantView[];
  readonly pinnedIdentity: string | null;
}

const promoteSpeaker = (options: PromoteSpeakerOptions) => {
  const speaker = options.offPage.find(({ isSpeaking, isLocal }) => isSpeaking && !isLocal);
  const swapIndex = options.onPage.findLastIndex(
    ({ identity, isLocal }) => !isLocal && identity !== options.pinnedIdentity,
  );

  if (speaker === undefined || swapIndex === -1) return options.onPage;

  return options.onPage.map((participant, index) => (index === swapIndex ? speaker : participant));
};

const spotlightLayout = (options: ComputeStageLayoutOptions): StageLayout => {
  const { pinned, rest, local } = orderForStage(options);
  const speaking = rest.filter(({ isSpeaking }) => isSpeaking);
  const quiet = rest.filter(({ isSpeaking }) => !isSpeaking);
  const ordered = [...pinned, ...speaking, ...quiet, ...local];
  const filmstrip = ordered.slice(0, FILMSTRIP_SIZE);

  return {
    mode: "spotlight",
    tiles: [],
    filmstrip,
    overflowCount: ordered.length - filmstrip.length,
    cols: 1,
    rows: 1,
    pageCount: 1,
    page: 0,
  };
};

export const computeStageLayout = (options: ComputeStageLayoutOptions): StageLayout => {
  if (options.screenShare !== null) return spotlightLayout(options);

  const pageSize = options.pageSize ?? STAGE_PAGE_SIZE;
  const { ordered } = orderForStage(options);
  const pageCount = Math.max(1, Math.ceil(ordered.length / pageSize));
  const page = Math.min(Math.max(options.page, 0), pageCount - 1);
  const start = page * pageSize;
  const onPage = ordered.slice(start, start + pageSize);
  const offPage = [...ordered.slice(0, start), ...ordered.slice(start + pageSize)];
  const tiles = promoteSpeaker({ onPage, offPage, pinnedIdentity: options.pinnedIdentity });
  const { cols, rows } = computeGridShape({ count: tiles.length, viewport: options.viewport });

  return {
    mode: "grid",
    tiles,
    filmstrip: [],
    overflowCount: ordered.length - tiles.length,
    cols,
    rows,
    pageCount,
    page,
  };
};

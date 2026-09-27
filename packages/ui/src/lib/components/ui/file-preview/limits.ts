import { Duration } from "effect";

const MIB = 1024 * 1024;

export const AUTO_LOAD_MAX_BYTES = 20 * MIB;

export const TEXT_MAX_BYTES = 512 * 1024;

export const SNIFF_BYTES = 8 * 1024;

export const TEXT_PREVIEW_MAX_BYTES = 6 * 1024;

export const TEXT_PREVIEW_MAX_LINES = 60;

export const TEXT_PREVIEW_MAX_LINE_CHARS = 1000;

export const CLICK_LOAD_MAX_BYTES = 100 * MIB;

export const BYTE_CACHE_BUDGET = 96 * MIB;

export const SNAPSHOT_MAX_WIDTH = 640;

export const PAGE_MAX_RENDER_WIDTH = 2400;

export const SHEET_MAX_ROWS = 5000;

export const SHEET_MAX_COLS = 200;

export const ARTIFACT_IDLE_TTL = Duration.seconds(60);

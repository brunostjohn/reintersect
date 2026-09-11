import type {
  CacheMode,
  CaptureOptions,
  ThrottleName,
  ThrottlePreset,
  ViewportName,
  ViewportPreset,
} from "./types.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SECTION_IDS } from "./probes.ts";

export const VIEWPORTS: Record<ViewportName, ViewportPreset> = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 2, gridColumns: 160, gridRows: 100 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, gridColumns: 60, gridRows: 130 },
};

export const THROTTLES: Record<ThrottleName, ThrottlePreset | null> = {
  none: null,
  fast3g: { latency: 150, download: 1_600_000, upload: 750_000 },
  slow4g: { latency: 60, download: 3_000_000, upload: 1_500_000 },
};

export const DEFAULT_OUT_DIRECTORY = join(tmpdir(), "landing-load-capture");

export const CAPTURE_ARGS = {
  origin: { type: "string" },
  label: { type: "string", default: "run" },
  viewport: { type: "string", default: "desktop" },
  cache: { type: "string", default: "cold" },
  at: { type: "string", default: "top" },
  throttle: { type: "string", default: "none" },
  cpu: { type: "string", default: "1" },
  scroll: { type: "boolean", default: false },
  "allow-google-fonts": { type: "boolean", default: false },
  repeat: { type: "string", default: "1" },
  out: { type: "string", default: DEFAULT_OUT_DIRECTORY },
  "settle-ms": { type: "string", default: "1000" },
  "quiet-ms": { type: "string", default: "600" },
} as const;

const oneOf = (name: string, value: string, allowed: string[]) => {
  if (allowed.includes(value)) return value;
  throw new Error(`--${name} must be one of ${allowed.join(", ")}; received ${value}`);
};

const positive = (name: string, value: string) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`--${name} must be a positive number; received ${value}`);
  }
  return parsed;
};

export const resolveOptions = (values: Record<string, string | boolean | undefined>) => {
  const text = (key: string, fallback: string) => {
    const value = values[key];
    return typeof value === "string" && value.length > 0 ? value : fallback;
  };
  const port = process.env.STACK_LANDING_PORT;
  const origin = text("origin", port ? `http://127.0.0.1:${port}` : "");
  if (!origin) {
    throw new Error(
      "no --origin and STACK_LANDING_PORT is unset: pass --origin or run through `pnpm stack exec --`",
    );
  }

  const cache = oneOf("cache", text("cache", "cold"), ["cold", "warm"]) as CacheMode;
  const at = text("at", "top");
  if (at !== "top" && !SECTION_IDS.includes(at)) {
    throw new Error(`--at must be top or one of ${SECTION_IDS.join(", ")}; received ${at}`);
  }
  if (at !== "top" && cache !== "warm") {
    throw new Error("--at <section> restores a scroll offset on reload, so it needs --cache warm");
  }

  return {
    origin: origin.replace(/\/$/, ""),
    label: text("label", "run"),
    viewport: oneOf("viewport", text("viewport", "desktop"), ["desktop", "mobile"]) as ViewportName,
    cache,
    at,
    throttle: oneOf("throttle", text("throttle", "none"), [
      "none",
      "fast3g",
      "slow4g",
    ]) as ThrottleName,
    cpu: positive("cpu", text("cpu", "1")),
    scroll: values.scroll === true,
    allowGoogleFonts: values["allow-google-fonts"] === true,
    repeat: positive("repeat", text("repeat", "1")),
    out: text("out", DEFAULT_OUT_DIRECTORY),
    settleMs: positive("settle-ms", text("settle-ms", "1000")),
    quietMs: positive("quiet-ms", text("quiet-ms", "600")),
  } satisfies CaptureOptions;
};

export interface RunDirectoryOptions {
  options: CaptureOptions;
  repeatIndex: number;
  startedAt: Date;
}

export const runDirectoryName = ({ options, repeatIndex, startedAt }: RunDirectoryOptions) => {
  const scroll = options.scroll ? "-scroll" : "";
  const repeat = repeatIndex > 0 ? `-repeat-${repeatIndex}` : "";
  const stamp = startedAt.toISOString().replace(/[:.]/g, "-");
  return `${options.label}-${options.viewport}-${options.cache}-${options.at}${scroll}${repeat}-${stamp}`;
};

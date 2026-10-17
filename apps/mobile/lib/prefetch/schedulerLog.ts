// i18n-ignore-file: opt-in developer console log, never shown to users
import type { PrefetchEvent, PrefetchSnapshot } from "./schedulerCore";
import { Array, Match } from "effect";

const KEY_PREVIEW_LENGTH = 48;

export const PREFETCH_LOG_ENABLED =
  process.env.NODE_ENV !== "production" && process.env.EXPO_PUBLIC_PREFETCH_LOG === "1";

const preview = (key: string) =>
  key.length > KEY_PREVIEW_LENGTH ? `${key.slice(0, KEY_PREVIEW_LENGTH)}…` : key;

const eventLine = (event: PrefetchEvent) =>
  Match.value(event).pipe(
    Match.discriminatorsExhaustive("kind")({
      wave: ({ keys }) => `wave ${Array.map(keys, preview).join(", ")}`,
      intent: ({ key }) => `intent ${preview(key)}`,
      evict: ({ key }) => `evict ${preview(key)}`,
      pause: ({ reason, ms }) => `pause ${reason} ${ms}ms`,
      rebind: () => "zero changed, released everything",
      open: () => "startup idle, draining",
    }),
  );

const snapshotLine = ({ gated, queued, held, inFlight, pausedMs }: PrefetchSnapshot) =>
  [
    ...(gated ? ["gated until startup idle"] : []),
    `queued i${queued.intent} v${queued.visible} l${queued.likely} b${queued.background}`,
    `in flight ${inFlight}`,
    `held ${held}`,
    ...(pausedMs > 0 ? [`paused ${pausedMs}ms`] : []),
  ].join(" · ");

export const logPrefetchEvent = (event: PrefetchEvent, snapshot: PrefetchSnapshot) => {
  // biome-ignore lint/suspicious/noConsole: opt-in dev log behind EXPO_PUBLIC_PREFETCH_LOG
  console.info(`[prefetch] ${eventLine(event)} | ${snapshotLine(snapshot)}`);
};

import type { TextStream } from "$lib/components/replica/types";
import { clamp01, cubicBezier } from "./motion";

export const STREAM_FADE_MS = 500;

const STREAM_EASE = cubicBezier([0.42, 0, 1, 1]);

export const SETTLED_STREAM: TextStream = { elapsedMs: STREAM_FADE_MS, durationMs: 0 };

export const streamSettled = ({ elapsedMs, durationMs }: TextStream) =>
  elapsedMs >= durationMs + STREAM_FADE_MS;

export const tokenOpacity = (stream: TextStream, arrival: number) => {
  const fade = clamp01((stream.elapsedMs - arrival * stream.durationMs) / STREAM_FADE_MS);

  if (fade <= 0) return 0;

  return fade >= 1 ? 1 : STREAM_EASE(fade);
};

export const streamTokens = (text: string) => {
  const parts = text.split(/(\s+)/).filter((token) => token.length > 0);

  return parts.map((token, index) => ({
    text: token,
    offset: parts.slice(0, index).join("").length,
    space: token.trim() === "",
  }));
};

import type { VoiceResolution } from "./types.ts";

const NAMED: ReadonlySet<VoiceResolution> = new Set(["auto", "confirmed", "labeled"]);

const HELD: ReadonlySet<VoiceResolution> = new Set(["confirmed", "labeled"]);

const PROBABLE: ReadonlySet<VoiceResolution> = new Set(["auto"]);

const UNLABELED: ReadonlySet<VoiceResolution> = new Set(["pending", "unknown"]);

const within = (set: ReadonlySet<VoiceResolution>) => (resolution: VoiceResolution | null) =>
  resolution !== null && set.has(resolution);

export const isNamedResolution = within(NAMED);

export const isHeldResolution = within(HELD);

export const isProbableResolution = within(PROBABLE);

export const needsLabel = within(UNLABELED);

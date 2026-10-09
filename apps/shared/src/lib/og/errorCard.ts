import type { ErrorCard, ErrorCardId } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { MARK_WRITTEN_DOTS } from "$lib/markDots";

export const ERROR_CARD_PATHS = {
  unavailable: "/og/unavailable.png",
  writing: "/og/writing.png",
  linkUnavailable: "/og/link-unavailable.png",
} as const satisfies Record<ErrorCardId, string>;

export const errorCard = (id: ErrorCardId) =>
  Match.value(id).pipe(
    Match.withReturnType<ErrorCard>(),
    Match.when("writing", () => ({
      id,
      title: m.calls_recap_share_not_ready_title(),
      detail: m.calls_recap_share_not_ready_preview(),
      writtenDots: MARK_WRITTEN_DOTS,
    })),
    Match.when("unavailable", () => ({
      id,
      title: m.calls_recap_share_missing_title(),
      detail: null,
      writtenDots: 0,
    })),
    Match.when("linkUnavailable", () => ({
      id,
      title: m.public_links_viewer_missing_title(),
      detail: null,
      writtenDots: 0,
    })),
    Match.exhaustive,
  );

import type { ErrorCardId } from "./types";
import { m } from "@reintersect/copy/messages";
import { MARK_WRITTEN_DOTS } from "$lib/markDots";

export const ERROR_CARD_PATHS = {
  unavailable: "/og/unavailable.png",
  writing: "/og/writing.png",
} as const satisfies Record<ErrorCardId, string>;

export const errorCard = (id: ErrorCardId) =>
  id === "writing"
    ? {
        id,
        title: m.calls_recap_share_not_ready_title(),
        detail: m.calls_recap_share_not_ready_preview(),
        writtenDots: MARK_WRITTEN_DOTS,
      }
    : { id, title: m.calls_recap_share_missing_title(), detail: null, writtenDots: 0 };

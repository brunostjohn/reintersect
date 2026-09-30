import type { RecapProcessingStatus } from "$lib/recapEvents";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export type SharedErrorKind = NonNullable<App.Error["kind"]>;

export type SharedErrorState = SharedErrorKind | "unexpected";

export type SharedErrorView = SharedErrorState | "writeFailed" | "skipped";

const SERVER_ERROR_STATUS = 500;

export const sharedErrorState = (status: number, kind: SharedErrorKind | undefined) => {
  if (kind !== undefined) return kind;

  return status >= SERVER_ERROR_STATUS ? "unexpected" : "missing";
};

export const sharedErrorView = (state: SharedErrorState, status: RecapProcessingStatus | null) => {
  if (state !== "notReady") return state;
  if (status === "failed") return "writeFailed";
  if (status === "skipped") return "skipped";

  return state;
};

export const sharedErrorCopy = Match.type<SharedErrorView>().pipe(
  Match.when("missing", () => ({
    title: m.calls_recap_share_missing_title(),
    hint: m.calls_recap_share_missing_hint(),
  })),
  Match.when("notReady", () => ({
    title: m.calls_recap_share_not_ready_title(),
    hint: m.calls_recap_share_not_ready_hint(),
  })),
  Match.when("failed", () => ({
    title: m.calls_recap_share_failed_title(),
    hint: m.calls_recap_share_failed_hint(),
  })),
  Match.when("unexpected", () => ({
    title: m.calls_recap_share_unexpected_title(),
    hint: m.calls_recap_share_unexpected_hint(),
  })),
  Match.when("writeFailed", () => ({
    title: m.calls_recap_share_write_failed_title(),
    hint: m.calls_recap_share_write_failed_hint(),
  })),
  Match.when("skipped", () => ({
    title: m.calls_recap_share_skipped_title(),
    hint: m.calls_recap_share_skipped_hint(),
  })),
  Match.exhaustive,
);

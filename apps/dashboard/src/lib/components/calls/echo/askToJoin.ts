import type { CallNudgeOutcome } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export type AskToJoinState = "idle" | "pending" | CallNudgeOutcome;

export const askToJoinLabel = (state: AskToJoinState) =>
  Match.value(state).pipe(
    Match.when("idle", () => m.calls_catchup_ask_to_join()),
    Match.when("pending", () => m.calls_catchup_ask_to_join()),
    Match.when("sent", () => m.calls_catchup_asked()),
    Match.when("already", () => m.calls_catchup_already_asked()),
    Match.when("failed", () => m.calls_catchup_ask_failed()),
    Match.exhaustive,
  );

export const canAsk = (state: AskToJoinState) => state === "idle" || state === "failed";

export const isSettled = (state: AskToJoinState) => state === "sent" || state === "already";

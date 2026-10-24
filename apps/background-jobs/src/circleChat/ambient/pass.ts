import type { AmbientCheck, AmbientConversation, AmbientWindowBounds } from "./types.ts";
import { Array, Clock, Effect, Option } from "effect";
import { instructionNotesFor } from "#circleAgent/notepad/load";
import { detectAndSchedule } from "#circleChat/proactive/detect";
import { DETECTION_SPEAKER, detectionVoiceUnits } from "#circleChat/proactive/detectSteps";
import { voiceFree } from "#circleChat/voice/claim";
import { pickLook } from "./accept.ts";
import { openAmbientGate } from "./gate.ts";
import { checkConversation } from "./jev.ts";
import { AMBIENT_MAX_CONVERSATIONS, busiestConversations, loadWindowMessages } from "./load.ts";
import { writeAmbientLog } from "./log.ts";
import { ambientJevModel } from "./questions.ts";
import { AmbientPassResult } from "./types.ts";

export const AMBIENT_BELOW_REASON = "below_threshold";

const firstFailure = (checks: ReadonlyArray<AmbientCheck>) =>
  Array.findFirst(checks, (check) =>
    check._tag === "Failed" ? Option.some(check.reason) : Option.none(),
  );

const voiceOpen = (nowMs: number) => (conversation: AmbientConversation) =>
  voiceFree({
    units: detectionVoiceUnits(conversation.postId, Option.some(conversation.anchor.id)),
    speaker: DETECTION_SPEAKER,
    now: new Date(nowMs),
  }).pipe(Effect.map(({ _tag }) => _tag === "VoiceFree"));

export interface RunAmbientPassOptions {
  readonly teamId: string;
  readonly window: AmbientWindowBounds;
  readonly requestKey: string;
}

export const runAmbientPass = Effect.fn("circleChat.ambient.pass")(function* ({
  teamId,
  window,
  requestKey,
}: RunAmbientPassOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const gate = yield* openAmbientGate({ teamId, nowMs });

  if (gate._tag === "Closed") return AmbientPassResult.Closed({ reason: gate.reason });

  const logged = { policy: gate, requestKey, window, nowMs };

  if (gate._tag === "Capped") {
    const logId = yield* writeAmbientLog({
      ...logged,
      verdict: "budget",
      reason: gate.reason,
      checks: [],
    });

    return AmbientPassResult.Logged({ verdict: "budget", logId });
  }

  const messages = yield* loadWindowMessages({ teamId, window });
  const conversations = yield* Effect.filter(busiestConversations(messages), voiceOpen(nowMs));

  if (!Array.isNonEmptyReadonlyArray(conversations)) return AmbientPassResult.Quiet();

  const notes = yield* instructionNotesFor(teamId);
  const model = yield* ambientJevModel;
  const instructions = Array.map(notes, ({ text }) => text);
  const checks = yield* Effect.forEach(
    conversations,
    (conversation) => checkConversation({ scope: gate.scope, conversation, instructions, model }),
    { concurrency: AMBIENT_MAX_CONVERSATIONS },
  );
  const look = pickLook({ checks, thresholds: gate.thresholds });

  if (Option.isNone(look)) {
    const failure = firstFailure(checks);
    const verdict = Option.isSome(failure) ? "jev_failed" : "below";
    const logId = yield* writeAmbientLog({
      ...logged,
      verdict,
      reason: Option.getOrElse(failure, () => AMBIENT_BELOW_REASON),
      checks,
    });

    return AmbientPassResult.Logged({ verdict, logId });
  }

  const { conversation: picked, signal, act } = look.value;
  const result = yield* detectAndSchedule({
    lane: "ambient",
    scope: gate.scope,
    postId: picked.postId,
    anchorMessageId: Option.some(picked.anchor.id),
    act,
    connectionMemberId: Option.filter(picked.anchor.authorMemberId, () => act === "incident"),
  });

  yield* Effect.annotateCurrentSpan({
    "circle_chat.ambient.signal": signal,
    "circle_chat.ambient.act": act,
  });

  return AmbientPassResult.Detected({ look: look.value, result });
});

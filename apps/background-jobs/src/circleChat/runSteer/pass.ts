import type { RunSteerTarget } from "./types";
import { modelText } from "@reintersect/chat-structuring/contract";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { runBrief } from "#circleAgent/runReport/material";
import { loadConversationContext } from "#circleChat/ambient/load";
import { circleAgentProactiveEnabled } from "#circleChat/proactive/spend";
import { evaluateOrganizationFlag } from "#memory/flag";
import { deliverSteer } from "./deliver";
import { judgeSteer } from "./jev";
import { loadSteerCandidates, loadSteerMessage, loadSteerTarget } from "./load";
import {
  acceptedMessageIds,
  judgedMessageIds,
  settleRunSteerLog,
  storedPass,
  writeRunSteerLog,
} from "./log";
import { runSteerJevModel } from "./questions";

const JEV_CONCURRENCY = 2;

interface JudgeWindowOptions {
  readonly target: RunSteerTarget;
  readonly requestKey: string;
}

const judgeWindow = Effect.fn("circleChat.runSteer.judgeWindow")(function* ({
  target,
  requestKey,
}: JudgeWindowOptions) {
  const judged = yield* judgedMessageIds(target);
  const candidates = yield* loadSteerCandidates({ target, judgedIds: judged });

  yield* Effect.annotateCurrentSpan({ "circle_chat.run_steer.candidates": candidates.length });

  if (!Array.isNonEmptyReadonlyArray(candidates)) return Option.none();

  const nowMs = yield* Clock.currentTimeMillis;
  const model = yield* runSteerJevModel;
  const brief = yield* runBrief(target.runId);
  const conversation = yield* loadConversationContext(target.postId);
  const privacy = Array.some(conversation.messages, ({ message }) => message.source !== "native");

  yield* Effect.annotateCurrentSpan({ "circle_chat.run_steer.privacy": privacy });

  const checks = yield* Effect.forEach(
    candidates,
    (message) =>
      judgeSteer({
        target,
        brief: Option.getOrElse(brief, () => ""),
        earlier: Array.filterMap(conversation.messages, (prior) =>
          Option.liftPredicate(
            { authorName: prior.authorName, text: modelText(prior.message).trim() },
            () =>
              prior.message.id !== message.id &&
              prior.message.createdAt < message.createdAt.toISOString(),
          ),
        ),
        message,
        model,
      }).pipe(withAiPrivacyWhen(privacy)),
    { concurrency: JEV_CONCURRENCY },
  );

  return Option.some(yield* writeRunSteerLog({ target, requestKey, nowMs, checks, privacy }));
});

export interface RunSteerPassOptions {
  readonly runId: string;
  readonly requestKey: string;
}

export const runSteerPass = Effect.fn("circleChat.runSteer.pass")(function* ({
  runId,
  requestKey,
}: RunSteerPassOptions) {
  const enabled = yield* circleAgentProactiveEnabled;

  if (!enabled) return "disabled" as const;

  const target = yield* loadSteerTarget(runId);

  if (Option.isNone(target)) return "ended" as const;

  if (target.value.circle.kind !== "chat") return "posts_circle" as const;

  const agentOn = yield* evaluateOrganizationFlag({
    flag: CIRCLE_AGENT_FLAG,
    organizationId: target.value.circle.organizationId,
  });

  if (!agentOn) return "agent_off" as const;

  const stored = yield* storedPass(requestKey);
  const pass = yield* Option.match(stored, {
    onSome: (found) => Effect.succeed(Option.some(found)),
    onNone: () => judgeWindow({ target: target.value, requestKey }),
  });

  if (Option.isNone(pass)) return "quiet" as const;

  const accepted = acceptedMessageIds(pass.value.output);
  const live = yield* Effect.if(Array.isNonEmptyReadonlyArray(accepted), {
    onTrue: () => loadSteerTarget(runId),
    onFalse: () => Effect.succeed(Option.none<RunSteerTarget>()),
  });
  const delivered = yield* Effect.transposeMapOption(live, (current) =>
    Effect.forEach(accepted, (messageId) =>
      loadSteerMessage(messageId).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.succeed(false),
            onSome: (message) =>
              deliverSteer({ target: current, message, via: "auto" }).pipe(
                Effect.map((result) => result.forwarded._tag === "Forwarded"),
              ),
          }),
        ),
      ),
    ),
  );
  const forwarded = Option.exists(delivered, (sent) => Array.some(sent, (each) => each));

  yield* settleRunSteerLog({ id: pass.value.id, forwarded });
  yield* Effect.annotateCurrentSpan({
    "circle_chat.run_steer.accepted": accepted.length,
    "circle_chat.run_steer.forwarded": forwarded,
  });

  return forwarded ? ("forwarded" as const) : ("judged" as const);
});

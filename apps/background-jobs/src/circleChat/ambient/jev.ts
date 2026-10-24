import type { JevFailure } from "#circleChat/jev/types";
import type { CircleScope } from "#circleChat/types";
import type { AmbientJevState } from "./state.ts";
import type { AmbientConversation, AmbientJevVerdict } from "./types.ts";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Clock, Effect, HashSet, Schema } from "effect";
import { jevRetry } from "#circleChat/jev/retry";
import { recordJevCall } from "#circleChat/proactive/spend";
import { loadConversationContext } from "./load.ts";
import { AMBIENT_JEV_QUESTIONS } from "./questions.ts";
import { ambientJevState } from "./state.ts";
import { AmbientCheck } from "./types.ts";

export const INVALID_AMBIENT_JEV_ANSWER = "InvalidJevAnswer";

export class AmbientJevError extends Schema.TaggedError<AmbientJevError>()("AmbientJevError", {
  outcome: Schema.Literal("unavailable", "failed"),
  reason: Schema.String,
}) {}

const Yes = Schema.Struct({ noul: Schema.Number.pipe(Schema.between(0, 1)) });

const AmbientAnswersSchema = Schema.Struct({
  ask: Yes,
  revisit: Yes,
  incident: Yes,
  to_agent: Yes,
  handled: Yes,
  social: Yes,
});

const failureOf = (error: JevFailure) =>
  error._tag === "TypeSafeRequestError"
    ? new AmbientJevError({ outcome: "failed", reason: error.cause._tag })
    : new AmbientJevError({ outcome: "unavailable", reason: error._tag });

export interface AskJevAboutConversationOptions {
  readonly state: AmbientJevState;
  readonly model: string;
}

interface AskCountedJevOptions<R> extends AskJevAboutConversationOptions {
  readonly countCall: Effect.Effect<void, never, R>;
}

const askCountedJev = Effect.fn("circleChat.ambient.askJev")(function* <R>({
  state,
  model,
  countCall,
}: AskCountedJevOptions<R>) {
  const typeSafe = yield* TypeSafe;

  const startedAt = yield* Clock.currentTimeMillis;
  const result = yield* typeSafe
    .systemOne({ model, state, questions: AMBIENT_JEV_QUESTIONS })
    .pipe(Effect.ensuring(countCall), Effect.retry(jevRetry), Effect.mapError(failureOf));
  const finishedAt = yield* Clock.currentTimeMillis;

  const decoded = yield* Schema.decodeUnknown(AmbientAnswersSchema)(result.answers).pipe(
    Effect.mapError(
      () => new AmbientJevError({ outcome: "failed", reason: INVALID_AMBIENT_JEV_ANSWER }),
    ),
  );
  const answers = {
    ask: decoded.ask.noul,
    revisit: decoded.revisit.noul,
    incident: decoded.incident.noul,
    to_agent: decoded.to_agent.noul,
    handled: decoded.handled.noul,
    social: decoded.social.noul,
  };

  yield* Effect.annotateCurrentSpan({
    "circle_chat.ambient_jev.ask": answers.ask,
    "circle_chat.ambient_jev.revisit": answers.revisit,
    "circle_chat.ambient_jev.incident": answers.incident,
    "circle_chat.ambient_jev.to_agent": answers.to_agent,
    "circle_chat.ambient_jev.handled": answers.handled,
    "circle_chat.ambient_jev.social": answers.social,
  });

  return {
    answers,
    model: result.model,
    inputTokens: result.usage.input_tokens,
    latencyMs: finishedAt - startedAt,
  } satisfies AmbientJevVerdict;
});

export const askJevAboutConversation = (options: AskJevAboutConversationOptions) =>
  askCountedJev({ ...options, countCall: Effect.void });

export interface CheckConversationOptions {
  readonly scope: CircleScope;
  readonly conversation: AmbientConversation;
  readonly instructions: ReadonlyArray<string>;
  readonly model: string;
}

export const checkConversation = Effect.fn("circleChat.ambient.check")(function* ({
  scope,
  conversation,
  instructions,
  model,
}: CheckConversationOptions) {
  const context = yield* loadConversationContext(conversation.postId);

  const privacy = Array.some(context.messages, ({ message }) => message.source !== "native");
  const state = ambientJevState({ context, fresh: conversation.messageIds, instructions });

  yield* Effect.annotateCurrentSpan({
    "circle_chat.ambient.post_id": conversation.postId,
    "circle_chat.ambient.new_messages": HashSet.size(conversation.messageIds),
  });

  return yield* askCountedJev({
    state,
    model,
    countCall: recordJevCall(scope.organizationId),
  }).pipe(
    Effect.map((verdict) => AmbientCheck.Answered({ conversation, verdict, privacy })),
    Effect.catchTag("AmbientJevError", ({ outcome, reason }) =>
      Effect.logWarning("Jev couldn't read a conversation, so the ambient pass skips it", {
        teamId: scope.teamId,
        postId: conversation.postId,
        outcome,
        reason,
      }).pipe(Effect.as(AmbientCheck.Failed({ conversation, outcome, reason, privacy }))),
    ),
  );
});

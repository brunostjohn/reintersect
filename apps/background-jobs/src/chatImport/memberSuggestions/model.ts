import type { ReasoningEffort } from "#ai";
import type { MatchRequest } from "#chatImport/memberSuggestions/types";
import { Effect, HashMap, Option, Schema } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import { withImportAiPrivacy } from "#chatImport/aiPrivacy";
import {
  CHAT_IMPORT_MATCH_PROMPT_VERSION,
  MemberMatchSchema,
  memberMatchPrompt,
} from "#chatImport/memberSuggestions/prompt";

const withMatchRetry = withModelRetry(
  makeModelRetrySchedule({
    base: "1 second",
    delayCap: "8 seconds",
    totalBudget: "30 seconds",
  }),
);

export class ChatImportMatchModelError extends Schema.TaggedError<ChatImportMatchModelError>()(
  "ChatImportMatchModelError",
  { memberId: Schema.String, message: Schema.String },
) {}

export interface ClassifyMatchWithLlmOptions {
  readonly request: MatchRequest;
  readonly model: string;
  readonly reasoningEffort: ReasoningEffort;
}

export const classifyMatchWithLlm = Effect.fn("chatImport.memberSuggestions.llm")(function* ({
  request,
  model,
  reasoningEffort,
}: ClassifyMatchWithLlmOptions) {
  const { prompt, handles } = memberMatchPrompt(request);
  const { memberId } = request.member;

  const response = yield* generateObject({
    model,
    prompt,
    schema: MemberMatchSchema,
    reasoningEffort,
    observability: {
      spanName: "chat_import_member_match",
      prompt: { name: "chat_import_member_match", version: CHAT_IMPORT_MATCH_PROMPT_VERSION },
      properties: { candidates: request.candidates.length },
    },
  }).pipe(
    withMatchRetry,
    withImportAiPrivacy(request.provider),
    Effect.mapError(
      () => new ChatImportMatchModelError({ memberId, message: "Could not match the member" }),
    ),
  );
  const answer = Option.fromNullable(response.value.personId);
  const personId = Option.flatMap(answer, (handle) => HashMap.get(handles, handle));
  const invalid = Option.isSome(answer) && Option.isNone(personId);

  yield* Effect.annotateCurrentSpan({
    "chat_import.member_match.candidates": request.candidates.length,
    "chat_import.member_match.picked": Option.isSome(personId),
    "chat_import.member_match.invalid": invalid,
  });

  return {
    decision: {
      memberId,
      personId: Option.getOrNull(personId),
      confidence: invalid ? ("low" as const) : response.value.confidence,
    },
    invalid,
    costUsd: response.costUsd ?? 0,
  };
});

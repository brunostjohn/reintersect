import type {
  MatchRequest,
  MemberMatchOutcome,
  MemberMatchSettings,
  SuggestMemberMatchesOptions,
} from "#chatImport/memberSuggestions/types";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Number, Option, pipe } from "effect";
import { assignSuggestions } from "#chatImport/memberSuggestions/assign";
import {
  CHAT_IMPORT_MATCH_CONCURRENCY,
  CHAT_IMPORT_MATCH_CONFIDENCE_FLOOR,
  chatImportMatchConfig,
} from "#chatImport/memberSuggestions/config";
import { guardContext, guardedDecision, guardFor } from "#chatImport/memberSuggestions/guards";
import { classifyMatchWithJev } from "#chatImport/memberSuggestions/jev";
import { classifyMatchWithLlm } from "#chatImport/memberSuggestions/model";
import { buildMatchRequests } from "#chatImport/memberSuggestions/shortlist";

interface ClassifyMemberOptions {
  readonly request: MatchRequest;
  readonly settings: MemberMatchSettings;
}

const classifyWithLlm = ({ request, settings }: ClassifyMemberOptions, jevFallback: boolean) =>
  classifyMatchWithLlm({
    request,
    model: settings.llmModel,
    reasoningEffort: settings.reasoningEffort,
  }).pipe(
    Effect.map(
      ({ decision, invalid, costUsd }) =>
        ({
          decision,
          answeredBy: "llm",
          jevFallback,
          invalid,
          costUsd,
          jevInputTokens: 0,
          jevSignals: null,
          guard: null,
        }) satisfies MemberMatchOutcome,
    ),
  );

const classifyMember = Effect.fn("chatImport.memberSuggestions.classify")(function* (
  options: ClassifyMemberOptions,
) {
  const typeSafe = yield* TypeSafe;

  const { request, settings } = options;

  return yield* Effect.if(settings.classifier === "jev" && typeSafe.isConfigured, {
    onTrue: () =>
      classifyMatchWithJev({ request, model: settings.jevModel }).pipe(
        Effect.map(
          ({ decision, signals, inputTokens }) =>
            ({
              decision,
              answeredBy: "jev",
              jevFallback: false,
              invalid: false,
              costUsd: 0,
              jevInputTokens: inputTokens,
              jevSignals: signals,
              guard: null,
            }) satisfies MemberMatchOutcome,
        ),
        Effect.catchTag("ChatImportMatchJevError", (error) =>
          Effect.logWarning("Jev could not match a member, using the LLM fallback", {
            memberId: error.memberId,
            reason: error.reason,
          }).pipe(Effect.zipRight(classifyWithLlm(options, true))),
        ),
      ),
    onFalse: () => classifyWithLlm(options, false),
  });
});

const unanswered = (request: MatchRequest) =>
  ({
    decision: { memberId: request.member.memberId, personId: null, confidence: "low" },
    answeredBy: "none",
    jevFallback: false,
    invalid: false,
    costUsd: 0,
    jevInputTokens: 0,
    jevSignals: null,
    guard: null,
  }) satisfies MemberMatchOutcome;

export interface MatchMembersOptions extends SuggestMemberMatchesOptions {
  readonly settings: MemberMatchSettings;
}

export const matchMembers = Effect.fn("chatImport.memberSuggestions.match")(function* ({
  settings,
  ...options
}: MatchMembersOptions) {
  const requests = buildMatchRequests(options);
  const shortlisted = Array.filter(requests, (request) =>
    Array.isNonEmptyReadonlyArray(request.candidates),
  );

  const classified = yield* Effect.forEach(
    shortlisted,
    (request) =>
      classifyMember({ request, settings }).pipe(
        Effect.catchTag("ChatImportMatchModelError", (error) =>
          Effect.logWarning("The model could not match a member, leaving them unsuggested", {
            memberId: error.memberId,
          }).pipe(Effect.as(unanswered(request))),
        ),
      ),
    { concurrency: CHAT_IMPORT_MATCH_CONCURRENCY },
  );
  const context = guardContext(requests);
  const outcomes = Array.map(classified, (outcome) => ({
    ...outcome,
    guard: pipe(
      Option.fromNullable(outcome.decision.personId),
      Option.flatMap((personId) =>
        guardFor(context, { memberId: outcome.decision.memberId, personId }),
      ),
      Option.getOrNull,
    ),
  }));
  const suggestions = assignSuggestions({
    decisions: Array.map(outcomes, (outcome) => guardedDecision(outcome.decision, outcome.guard)),
    floor: settings.floor,
  });
  const count = (answeredBy: MemberMatchOutcome["answeredBy"]) =>
    Array.filter(outcomes, (outcome) => outcome.answeredBy === answeredBy).length;

  yield* Effect.annotateCurrentSpan({
    "chat_import.member_suggestions.provider": options.provider,
    "chat_import.member_suggestions.classifier": settings.classifier,
    "chat_import.member_suggestions.members": options.members.length,
    "chat_import.member_suggestions.people": options.people.length,
    "chat_import.member_suggestions.shortlisted": shortlisted.length,
    "chat_import.member_suggestions.jev_answered": count("jev"),
    "chat_import.member_suggestions.llm_answered": count("llm"),
    "chat_import.member_suggestions.failed": count("none"),
    "chat_import.member_suggestions.invalid": Array.filter(outcomes, (outcome) => outcome.invalid)
      .length,
    "chat_import.member_suggestions.guarded": Array.filter(
      outcomes,
      (outcome) => outcome.guard !== null,
    ).length,
    "chat_import.member_suggestions.cost_usd": Number.sumAll(
      Array.map(outcomes, (outcome) => outcome.costUsd),
    ),
    "chat_import.member_suggestions.suggestions": suggestions.length,
  });

  return { requests, outcomes, suggestions };
});

export const suggestMemberMatches = Effect.fn("chatImport.suggestMemberMatches")(function* (
  options: SuggestMemberMatchesOptions,
) {
  const config = yield* Effect.orDie(chatImportMatchConfig);

  const { suggestions } = yield* matchMembers({
    ...options,
    settings: { ...config, floor: CHAT_IMPORT_MATCH_CONFIDENCE_FLOOR },
  });

  return suggestions;
});

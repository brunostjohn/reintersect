import type { ResolvedMemberMatch } from "#chatImport/memberMatches";
import { PrismaService } from "@reintersect/database";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { Array, Effect } from "effect";
import { DbError } from "#errors/index";

const dbFailure = (message: string) => () => new DbError({ message });

interface DismissChatImportSuggestionsOptions {
  readonly importId: string;
  readonly personIds: ReadonlyArray<string>;
}

export const dismissChatImportSuggestions = Effect.fn("chatImport.dismissSuggestions")(function* ({
  importId,
  personIds,
}: DismissChatImportSuggestionsOptions) {
  const db = yield* PrismaService;

  const unique = Array.dedupe(personIds);

  if (!Array.isNonEmptyReadonlyArray(unique)) return 0;

  const found = yield* db.chatImportPerson
    .count({ where: { importId, id: { in: unique } } })
    .pipe(Effect.mapError(dbFailure("Failed to load the suggested people")));

  if (found !== unique.length) {
    return yield* new ChatImportStateError({ expected: "suggested person" });
  }

  const { count } = yield* db.chatImportPerson
    .updateMany({
      where: { importId, id: { in: unique }, suggestedMemberId: { not: null } },
      data: { suggestedMemberId: null },
    })
    .pipe(Effect.mapError(dbFailure("Failed to dismiss the suggested matches")));

  yield* Effect.annotateCurrentSpan({ "chat_import.suggestions_dismissed": count });

  return count;
});

interface SuggestionFacts {
  readonly matchedMemberId: string | null;
  readonly suggestedMemberId: string | null;
}

interface SuggestionReviewOptions {
  readonly matched: ReadonlyArray<ResolvedMemberMatch>;
  readonly dismissed: number;
  readonly people: ReadonlyArray<SuggestionFacts>;
}

export const suggestionReviewCounts = ({ matched, dismissed, people }: SuggestionReviewOptions) => {
  const accepted = Array.filter(matched, ({ suggested }) => suggested).length;
  const pending = Array.filter(
    people,
    ({ matchedMemberId, suggestedMemberId }) =>
      matchedMemberId === null && suggestedMemberId !== null,
  ).length;

  return {
    suggested_matches: pending + accepted + dismissed,
    suggestions_accepted: accepted,
    suggestions_dismissed: dismissed,
  };
};

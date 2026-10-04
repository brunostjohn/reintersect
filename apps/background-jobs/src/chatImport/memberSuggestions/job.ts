import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { loadSuggestionInputs } from "#chatImport/memberSuggestions/inputs";
import { persistMemberSuggestions } from "#chatImport/memberSuggestions/persist";
import { suggestMemberMatches } from "#chatImport/memberSuggestions/suggest";
import { importAnalyticsSession } from "#chatImport/runState";

export const runMemberSuggestions = Effect.fn("chatImport.memberSuggestions.run")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const imported = Option.filter(
    Option.fromNullable(yield* db.chatImport.findUnique({ where: { id: importId } })),
    ({ status, peopleConfirmedAt }) => status === "active" && peopleConfirmedAt === null,
  );

  if (Option.isNone(imported)) return;

  const { provider } = imported.value;
  const { members, people } = yield* loadSuggestionInputs(imported.value);
  const suggestions = yield* Effect.if(
    Array.isNonEmptyReadonlyArray(members) && Array.isNonEmptyReadonlyArray(people),
    {
      onTrue: () => suggestMemberMatches({ provider, members, people }),
      onFalse: () => Effect.succeed(Array.empty()),
    },
  );
  const { open, pending } = yield* persistMemberSuggestions({ importId, suggestions });

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.provider": provider,
    "chat_import.suggestion_members": members.length,
    "chat_import.suggestion_people": people.length,
    "chat_import.suggestions": suggestions.length,
  });

  if (!open) return;

  const session = yield* importAnalyticsSession(imported.value);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_member_suggestions_ready", {
        import_id: importId,
        provider,
        members_considered: members.length,
        suggestions: pending,
      }),
  });
});

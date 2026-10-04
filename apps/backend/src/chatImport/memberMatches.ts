import { PrismaService } from "@reintersect/database";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { claimChatImportPeople } from "#chatImport/claim";
import { DbError } from "#errors/index";

const dbFailure = (message: string) => () => new DbError({ message });

export interface ChatImportMemberMatch {
  readonly personId: string;
  readonly memberId: string;
}

export interface ResolvedMemberMatch extends ChatImportMemberMatch {
  readonly userId: string;
  readonly applied: boolean;
  readonly suggested: boolean;
}

interface ResolveChatImportMemberMatchesOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly matches: ReadonlyArray<ChatImportMemberMatch>;
}

export const resolveChatImportMemberMatches = Effect.fn("chatImport.resolveMemberMatches")(
  function* ({ importId, organizationId, matches }: ResolveChatImportMemberMatchesOptions) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(matches)) return Array.empty<ResolvedMemberMatch>();

    const personIds = Array.map(matches, ({ personId }) => personId);
    const memberIds = Array.map(matches, ({ memberId }) => memberId);
    const unmatchable = new ChatImportStateError({ expected: "matchable person" });

    if (
      Array.dedupe(personIds).length !== matches.length ||
      Array.dedupe(memberIds).length !== matches.length
    ) {
      return yield* unmatchable;
    }

    const people = yield* db.chatImportPerson
      .findMany({
        where: { importId, id: { in: personIds }, isBot: false, isDeleted: false },
        select: { id: true, matchedMemberId: true, suggestedMemberId: true },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the people to match")));
    const members = yield* db.member
      .findMany({
        where: { organizationId, id: { in: memberIds }, deactivated: false },
        select: { id: true, userId: true },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the members to match")));
    const taken = yield* db.chatImportPerson
      .findMany({
        where: { importId, matchedMemberId: { in: memberIds } },
        select: { id: true, matchedMemberId: true },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the members already matched")));
    const personById = HashMap.fromIterable(
      Array.map(people, (person) => [person.id, person] as const),
    );
    const userByMember = HashMap.fromIterable(
      Array.map(members, ({ id, userId }) => [id, userId] as const),
    );
    const resolved = Array.map(matches, ({ personId, memberId }) =>
      pipe(
        Option.all({
          person: HashMap.get(personById, personId),
          userId: HashMap.get(userByMember, memberId),
        }),
        Option.filter(
          ({ person }) => person.matchedMemberId === null || person.matchedMemberId === memberId,
        ),
        Option.filter(
          () =>
            !Array.some(
              taken,
              ({ id, matchedMemberId }) => matchedMemberId === memberId && id !== personId,
            ),
        ),
        Option.map(
          ({ person, userId }): ResolvedMemberMatch => ({
            personId,
            memberId,
            userId,
            applied: person.matchedMemberId !== null,
            suggested: person.suggestedMemberId === memberId,
          }),
        ),
      ),
    );

    return yield* Option.match(Option.all(resolved), {
      onNone: () => Effect.fail(unmatchable),
      onSome: Effect.succeed,
    });
  },
);

export const claimChatImportMemberMatches = Effect.fn("chatImport.claimMemberMatches")(
  (importId: string, matches: ReadonlyArray<ResolvedMemberMatch>) =>
    Effect.forEach(
      Array.filter(matches, ({ applied }) => !applied),
      ({ personId, memberId, userId }) =>
        claimChatImportPeople({
          memberId,
          userId,
          people: { id: personId, importId },
          inviteStatus: "alreadyMember",
        }),
      { discard: true },
    ),
);

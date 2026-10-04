import type { SuggestionMember, SuggestionPerson } from "#chatImport/memberSuggestions/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, String } from "effect";

const emailLocalPart = (email: string | null | undefined) =>
  pipe(
    Option.fromNullable(email),
    Option.map((address) => Array.headNonEmpty(String.split(address.trim().toLowerCase(), "@"))),
    Option.filter(String.isNonEmpty),
    Option.getOrNull,
  );

export const loadSuggestionInputs = Effect.fn("chatImport.memberSuggestions.loadInputs")(
  function* ({ id: importId, organizationId }: ChatImportRow) {
    const db = yield* PrismaService;

    const members = yield* db.member.findMany({
      where: { organizationId, deactivated: false, chatImportPeople: { none: { importId } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, user: { select: { name: true, email: true } } },
    });
    const people = yield* db.chatImportPerson.findMany({
      where: {
        importId,
        matchedMemberId: null,
        isBot: false,
        isDeleted: false,
        isPlaceholder: false,
        inviteDecision: { not: "excluded" },
      },
      orderBy: { id: "asc" },
      select: {
        id: true,
        displayName: true,
        realName: true,
        username: true,
        contact: { select: { email: true } },
      },
    });

    return {
      members: Array.map(
        members,
        ({ id, user }): SuggestionMember => ({
          memberId: id,
          name: user.name,
          emailLocalPart: emailLocalPart(user.email),
        }),
      ),
      people: Array.map(
        people,
        (person): SuggestionPerson => ({
          personId: person.id,
          displayName: person.displayName,
          realName: person.realName,
          username: person.username,
          emailLocalPart: emailLocalPart(person.contact?.email),
        }),
      ),
    };
  },
);

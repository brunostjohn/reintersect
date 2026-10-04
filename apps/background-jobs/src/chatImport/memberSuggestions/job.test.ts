import type {
  MemberSuggestion,
  SuggestMemberMatchesOptions,
} from "#chatImport/memberSuggestions/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled, TypeSafe } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { ChatImportSuggestMemberMatches } from "#jobs/chatImportSuggestMemberMatches";

const IMPORT_ID = "chat-import-member-suggestions";

const fake = vi.hoisted(() => ({
  calls: [] as Array<SuggestMemberMatchesOptions>,
  suggestions: [] as ReadonlyArray<MemberSuggestion>,
}));

vi.mock("#chatImport/memberSuggestions/suggest", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    suggestMemberMatches: (options: SuggestMemberMatchesOptions) =>
      EffectRuntime.sync(() => {
        fake.calls.push(options);

        return fake.suggestions;
      }),
  };
});

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: false,
      systemOne: () => Effect.die("The suggestion job tests stub the matching engine"),
    }),
  ),
);

const runJob = ChatImportSuggestMemberMatches.run({ importId: IMPORT_ID }, Option.none());

const reset = (suggestions: ReadonlyArray<MemberSuggestion>) =>
  Effect.sync(() => {
    fake.calls.length = 0;
    fake.suggestions = suggestions;
  });

const seedImport = Effect.fn("test.seedSuggestionImport")(function* (
  peopleConfirmedAt: Date | null,
) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      peopleConfirmedAt,
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      {
        id: "p-maya",
        importId: IMPORT_ID,
        sourceUserId: "U1",
        displayName: "maya",
        realName: "Maya Ortiz",
      },
      {
        id: "p-austin",
        importId: IMPORT_ID,
        sourceUserId: "U2",
        displayName: "Austin",
        matchedMemberId: AUSTIN_MEMBER_ID,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      },
      { id: "p-bot", importId: IMPORT_ID, sourceUserId: "B1", displayName: "GitHub", isBot: true },
      {
        id: "p-gone",
        importId: IMPORT_ID,
        sourceUserId: "U3",
        displayName: "Gone",
        isDeleted: true,
      },
      {
        id: "p-ghost",
        importId: IMPORT_ID,
        sourceUserId: "U4",
        displayName: "U4",
        isPlaceholder: true,
      },
      {
        id: "p-zed",
        importId: IMPORT_ID,
        sourceUserId: "U5",
        displayName: "zed",
        username: "zed_1993",
        suggestedMemberId: BRUNO_MEMBER_ID,
      },
    ],
  });
  yield* db.chatImportPersonContact.create({
    data: { personId: "p-maya", email: "Maya.O@Gmail.test" },
  });
});

const suggestedBy = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.chatImportPerson.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { id: "asc" },
    select: { id: true, suggestedMemberId: true, matchedMemberId: true, inviteStatus: true },
  });

  return new Map(Array.map(rows, (row) => [row.id, row] as const));
});

const readyEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "import_member_suggestions_ready");
});

describe("ChatImportSuggestMemberMatches", () => {
  it.effect("suggests unmatched humans to unmatched members and stores the picks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset([{ personId: "p-maya", memberId: FABIA_MEMBER_ID }]);
      yield* seedImport(null);
      yield* runJob;

      const members = yield* db.member.findMany({
        where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: { user: true },
      });
      const fabia = Array.findFirst(members, ({ id }) => id === FABIA_MEMBER_ID);
      const people = yield* suggestedBy;

      expect(fake.calls).toHaveLength(1);
      expect(fake.calls[0]?.provider).toBe("slack");
      expect(Array.map(fake.calls[0]?.members ?? [], ({ memberId }) => memberId)).toEqual(
        Array.filterMap(members, ({ id }) =>
          Option.liftPredicate(id, (memberId) => memberId !== AUSTIN_MEMBER_ID),
        ),
      );
      expect(
        Array.findFirst(
          fake.calls[0]?.members ?? [],
          ({ memberId }) => memberId === FABIA_MEMBER_ID,
        ),
      ).toEqual(
        Option.map(fabia, ({ id, user }) => ({
          memberId: id,
          name: user.name,
          emailLocalPart: user.email.toLowerCase().split("@")[0],
        })),
      );
      expect(fake.calls[0]?.people).toEqual([
        {
          personId: "p-maya",
          displayName: "maya",
          realName: "Maya Ortiz",
          username: null,
          emailLocalPart: "maya.o",
        },
        {
          personId: "p-zed",
          displayName: "zed",
          realName: "",
          username: "zed_1993",
          emailLocalPart: null,
        },
      ]);
      expect(people.get("p-maya")?.suggestedMemberId).toBe(FABIA_MEMBER_ID);
      expect(people.get("p-zed")?.suggestedMemberId).toBeNull();
      expect(people.get("p-austin")).toMatchObject({
        suggestedMemberId: null,
        matchedMemberId: AUSTIN_MEMBER_ID,
        inviteStatus: "alreadyMember",
      });
      expect(Array.map(yield* readyEvents, ({ properties }) => properties)).toMatchObject([
        {
          import_id: IMPORT_ID,
          provider: "slack",
          members_considered: members.length - 1,
          suggestions: 1,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never suggests onto a matched person or a member matched elsewhere", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset([
        { personId: "p-austin", memberId: FABIA_MEMBER_ID },
        { personId: "p-maya", memberId: AUSTIN_MEMBER_ID },
        { personId: "p-zed", memberId: BRUNO_MEMBER_ID },
      ]);
      yield* seedImport(null);

      const before = yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: "p-zed" } });

      yield* runJob;

      const people = yield* suggestedBy;
      const after = yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: "p-zed" } });

      expect(people.get("p-austin")?.suggestedMemberId).toBeNull();
      expect(people.get("p-maya")?.suggestedMemberId).toBeNull();
      expect(people.get("p-zed")?.suggestedMemberId).toBe(BRUNO_MEMBER_ID);
      expect(after.updatedAt).toEqual(before.updatedAt);
      expect(Array.map(yield* readyEvents, ({ properties }) => properties?.suggestions)).toEqual([
        1,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves an import alone once its people are confirmed", () =>
    Effect.gen(function* () {
      yield* reset([{ personId: "p-maya", memberId: FABIA_MEMBER_ID }]);
      yield* seedImport(new Date("2026-10-04T00:00:00.000Z"));
      yield* runJob;

      const people = yield* suggestedBy;

      expect(fake.calls).toEqual([]);
      expect(people.get("p-maya")?.suggestedMemberId).toBeNull();
      expect(people.get("p-zed")?.suggestedMemberId).toBe(BRUNO_MEMBER_ID);
      expect(yield* readyEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips the model and clears stale picks when nobody is left to match", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset([{ personId: "p-maya", memberId: FABIA_MEMBER_ID }]);
      yield* seedImport(null);
      yield* db.chatImportPerson.updateMany({
        where: { id: { in: ["p-maya", "p-zed"] } },
        data: { isDeleted: true },
      });
      yield* runJob;

      const people = yield* suggestedBy;

      expect(fake.calls).toEqual([]);
      expect(people.get("p-zed")?.suggestedMemberId).toBeNull();
      expect(Array.map(yield* readyEvents, ({ properties }) => properties?.suggestions)).toEqual([
        0,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});

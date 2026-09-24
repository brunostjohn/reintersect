import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { buildMemoryMemberDirectory, MEMORY_MEMBER_DIRECTORY_LIMIT } from "#memory/memberDirectory";

const testLayer = createAllDbsLayer({ seed: true });

const NAMELESS_MEMBER_ID = "directorynamelessmember1";
const NAMELESS_USER_ID = "directorynamelessuser001";

const addNamelessMember = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.user.create({
    data: {
      id: NAMELESS_USER_ID,
      name: "",
      email: "nameless@example.com",
      emailVerified: false,
      firstName: null,
      lastName: null,
    },
  });
  yield* db.member.create({
    data: {
      id: NAMELESS_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      userId: NAMELESS_USER_ID,
      role: "member",
    },
  });
});

describe("buildMemoryMemberDirectory", () => {
  it.effect(
    "lists the workspace members who did not write in the source",
    () =>
      Effect.gen(function* () {
        const directory = yield* buildMemoryMemberDirectory({
          excludedMemberIds: [BRUNO_MEMBER_ID],
          handleOffset: 1,
          organizationId: REINTERSECT_ORG_ID,
        });
        const memberIds = Array.map(directory.memberIdentities, (entry) => entry.memberId);

        expect(memberIds).toContain(FABIA_MEMBER_ID);
        expect(memberIds).toContain(AUSTIN_MEMBER_ID);
        expect(memberIds).not.toContain(BRUNO_MEMBER_ID);
        expect(directory.members.length).toBeLessThanOrEqual(MEMORY_MEMBER_DIRECTORY_LIMIT);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "continues the person handles and pairs each one with its member id",
    () =>
      Effect.gen(function* () {
        const directory = yield* buildMemoryMemberDirectory({
          excludedMemberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
          handleOffset: 2,
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(Array.map(directory.members, ({ handle }) => handle)).toStrictEqual(
          Array.map(directory.memberIdentities, ({ handle }) => handle),
        );
        expect(directory.members[0]?.handle).toBe("m3");
        expect(Array.every(directory.members, ({ name }) => name.length > 0)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a member nobody can name",
    () =>
      Effect.gen(function* () {
        yield* addNamelessMember;

        const directory = yield* buildMemoryMemberDirectory({
          excludedMemberIds: [BRUNO_MEMBER_ID],
          handleOffset: 1,
          organizationId: REINTERSECT_ORG_ID,
        });

        expect(Array.map(directory.memberIdentities, (entry) => entry.memberId)).not.toContain(
          NAMELESS_MEMBER_ID,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

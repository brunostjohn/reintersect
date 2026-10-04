import type { SnapshotPerson } from "@reintersect/chat-import";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { matchDiscordMembers } from "#chatImport/discord/snapshot/members";
import { upsertSnapshotPeople } from "#chatImport/people";

const IMPORT_ID = "discord-member-matches";

const INSTALLER = "D-INSTALLER";

const testLayer = createAllDbsLayer({ seed: true });

const person = (sourceUserId: string, fields: Partial<SnapshotPerson> = {}): SnapshotPerson => ({
  sourceUserId,
  teamId: null,
  displayName: sourceUserId,
  username: null,
  realName: "",
  title: "",
  email: null,
  avatarUrl: null,
  isBot: false,
  isDeleted: false,
  isGuest: false,
  isAdmin: false,
  tz: null,
  ...fields,
});

const seedImport = Effect.fn("test.seedDiscordMatchImport")(function* (source: "oauth" | "export") {
  const db = yield* PrismaService;

  return yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source,
      private: { create: { sourceUserId: INSTALLER } },
    },
  });
});

interface LinkDiscordOptions {
  readonly memberId: string;
  readonly accountId: string;
}

const linkDiscord = Effect.fn("test.linkDiscord")(function* ({
  memberId,
  accountId,
}: LinkDiscordOptions) {
  const db = yield* PrismaService;

  const { userId } = yield* db.member.findUniqueOrThrow({ where: { id: memberId } });

  yield* db.account.create({ data: { userId, providerId: "discord", accountId } });

  return userId;
});

const seedLinkedNonMember = Effect.fn("test.seedLinkedNonMember")(function* (
  id: string,
  deactivated: boolean,
) {
  const db = yield* PrismaService;

  const user = yield* db.user.create({
    data: { id, name: id, email: `${id}@discord-match.test`, emailVerified: true },
  });

  yield* Effect.when(
    db.member.create({
      data: { organizationId: REINTERSECT_ORG_ID, userId: user.id, role: "member", deactivated },
    }),
    () => deactivated,
  );
  yield* db.account.create({ data: { userId: user.id, providerId: "discord", accountId: id } });

  return id;
});

const loadPeople = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.chatImportPerson.findMany({ where: { importId: IMPORT_ID } });

  return new Map(Array.map(rows, (row) => [row.sourceUserId, row] as const));
});

const upsert = (people: ReadonlyArray<SnapshotPerson>) =>
  upsertSnapshotPeople({ importId: IMPORT_ID, organizationId: REINTERSECT_ORG_ID, people });

describe("matchDiscordMembers", () => {
  it.effect("matches the installer to the member who started a bot import", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const imported = yield* seedImport("oauth");
      const bruno = yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } });

      yield* upsert([person(INSTALLER), person("D-OTHER")]);

      expect(yield* matchDiscordMembers(imported)).toBe(1);

      const people = yield* loadPeople;

      expect(people.get(INSTALLER)).toMatchObject({
        matchedMemberId: BRUNO_MEMBER_ID,
        matchedUserId: bruno.userId,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      });
      expect(people.get("D-OTHER")).toMatchObject({
        matchedMemberId: null,
        matchedUserId: null,
        inviteStatus: "notInvited",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("matches people whose Discord account belongs to an active member", () =>
    Effect.gen(function* () {
      const imported = yield* seedImport("export");
      const fabiaUserId = yield* linkDiscord({ memberId: FABIA_MEMBER_ID, accountId: "D-FABIA" });
      const gone = yield* seedLinkedNonMember("D-GONE", true);
      const outsider = yield* seedLinkedNonMember("D-OUTSIDER", false);

      yield* linkDiscord({ memberId: AUSTIN_MEMBER_ID, accountId: "D-BOT" });
      yield* upsert([
        person(INSTALLER),
        person("D-FABIA"),
        person("D-BOT", { isBot: true }),
        person(gone),
        person(outsider),
      ]);

      expect(yield* matchDiscordMembers(imported)).toBe(1);

      const people = yield* loadPeople;

      expect(people.get("D-FABIA")).toMatchObject({
        matchedMemberId: FABIA_MEMBER_ID,
        matchedUserId: fabiaUserId,
        inviteStatus: "alreadyMember",
      });
      expect(
        Array.map([INSTALLER, "D-BOT", gone, outsider], (id) => people.get(id)?.matchedMemberId),
      ).toStrictEqual([null, null, null, null]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps every match when the snapshot runs again and never matches twice", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const imported = yield* seedImport("oauth");
      const austin = yield* db.member.findUniqueOrThrow({ where: { id: AUSTIN_MEMBER_ID } });

      yield* linkDiscord({ memberId: BRUNO_MEMBER_ID, accountId: "D-BRUNO-ALT" });
      yield* linkDiscord({ memberId: FABIA_MEMBER_ID, accountId: "D-POSTED" });
      yield* upsert([
        person(INSTALLER),
        person("D-BRUNO-ALT"),
        person("D-CLAIMED"),
        person("D-POSTED"),
      ]);
      yield* matchDiscordMembers(imported);

      const actor = yield* db.actor.create({ data: { kind: "imported", displayName: "Posted" } });

      yield* db.chatImportPerson.updateMany({
        where: { importId: IMPORT_ID, sourceUserId: "D-CLAIMED" },
        data: {
          matchedMemberId: AUSTIN_MEMBER_ID,
          matchedUserId: austin.userId,
          inviteStatus: "joined",
        },
      });
      yield* db.chatImportPerson.updateMany({
        where: { importId: IMPORT_ID, sourceUserId: "D-POSTED" },
        data: { matchedMemberId: null, matchedUserId: null, actorId: actor.id },
      });
      yield* upsert([
        person(INSTALLER, { displayName: "Renamed" }),
        person("D-BRUNO-ALT"),
        person("D-CLAIMED"),
        person("D-POSTED"),
      ]);

      expect(yield* matchDiscordMembers(imported)).toBe(0);

      const people = yield* loadPeople;

      expect(people.get(INSTALLER)).toMatchObject({
        displayName: "Renamed",
        matchedMemberId: BRUNO_MEMBER_ID,
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
      });
      expect(people.get("D-CLAIMED")).toMatchObject({
        matchedMemberId: AUSTIN_MEMBER_ID,
        matchedUserId: austin.userId,
        inviteStatus: "joined",
      });
      expect(people.get("D-BRUNO-ALT")?.matchedMemberId).toBeNull();
      expect(people.get("D-POSTED")?.matchedMemberId).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );
});

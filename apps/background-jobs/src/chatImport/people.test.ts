import type { SnapshotPerson } from "@reintersect/chat-import";
import { describe, expect, it, vi } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { ensurePlaceholderPeople, upsertSnapshotPeople } from "#chatImport/people";

const IMPORT_ID = "chat-import-people";
const OUTSIDER_EMAIL = "outsider@slack-import.test";
const INVITED_EMAIL = "invited@slack-import.test";

const testLayer = createAllDbsLayer({ seed: true });

const person = (
  fields: Partial<SnapshotPerson> & Pick<SnapshotPerson, "sourceUserId">,
): SnapshotPerson => ({
  teamId: null,
  displayName: fields.sourceUserId,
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

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: BRUNO_MEMBER_ID },
    include: { user: true },
  });
  const outsider = yield* db.user.create({
    data: {
      id: "chat-import-outsider",
      name: "Outsider",
      email: OUTSIDER_EMAIL,
      emailVerified: true,
    },
  });
  const invitation = yield* db.invitation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      email: INVITED_EMAIL,
      status: "pending",
      expiresAt: new Date(Date.now() + 86_400_000),
      inviterId: BRUNO_USER_ID,
    },
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
    },
  });

  return { member, outsider, invitation };
});

const loadPeople = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.chatImportPerson.findMany({
    where: { importId: IMPORT_ID },
    include: { contact: true },
  });

  return new Map(Array.map(rows, (row) => [row.sourceUserId, row] as const));
});

describe("upsertSnapshotPeople", () => {
  it.effect("classifies people against members, users and invitations", () =>
    Effect.gen(function* () {
      const { member, outsider, invitation } = yield* seed;

      const upserted = yield* upsertSnapshotPeople({
        importId: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        people: [
          person({ sourceUserId: "UMEMBER", email: member.user.email.toUpperCase() }),
          person({ sourceUserId: "UOUTSIDER", email: OUTSIDER_EMAIL, username: "outsider" }),
          person({ sourceUserId: "UINVITED", email: INVITED_EMAIL }),
          person({ sourceUserId: "UGUEST", email: "guest@slack-import.test", isGuest: true }),
          person({ sourceUserId: "UBOT", email: "bot@slack-import.test", isBot: true }),
          person({ sourceUserId: "UGONE", email: "gone@slack-import.test", isDeleted: true }),
          person({ sourceUserId: "USLACKBOT" }),
          person({ sourceUserId: "UNOEMAIL" }),
          person({ sourceUserId: "UNEW", email: "new@slack-import.test" }),
          person({ sourceUserId: "UNEW", email: "new@slack-import.test" }),
        ],
      });
      const people = yield* loadPeople;

      expect(upserted).toBe(9);
      expect(people.get("UMEMBER")).toMatchObject({
        inviteDecision: "existing",
        inviteStatus: "alreadyMember",
        matchedMemberId: BRUNO_MEMBER_ID,
        matchedUserId: member.userId,
        contact: { email: member.user.email.toLowerCase() },
      });
      expect(people.get("UOUTSIDER")).toMatchObject({
        inviteDecision: "invite",
        inviteStatus: "notInvited",
        matchedUserId: outsider.id,
        matchedMemberId: null,
      });
      expect(people.get("UINVITED")).toMatchObject({
        inviteDecision: "invite",
        inviteStatus: "invited",
        invitationId: invitation.id,
      });
      expect(people.get("UGUEST")).toMatchObject({ inviteDecision: "skip", isGuest: true });
      expect(people.get("UBOT")?.inviteDecision).toBe("excluded");
      expect(people.get("UGONE")?.inviteDecision).toBe("excluded");
      expect(people.get("USLACKBOT")?.inviteDecision).toBe("excluded");
      expect(people.get("UNOEMAIL")?.inviteDecision).toBe("skip");
      expect(people.get("UNEW")).toMatchObject({
        inviteDecision: "invite",
        inviteStatus: "notInvited",
        matchedUserId: null,
        isPlaceholder: false,
        contact: { email: "new@slack-import.test" },
      });
      expect(people.get("UMEMBER")?.username).toBeNull();
      expect(people.get("UOUTSIDER")?.username).toBe("outsider");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps confirmed invite decisions when the snapshot runs again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* upsertSnapshotPeople({
        importId: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        people: [person({ sourceUserId: "UNEW", email: "new@slack-import.test" })],
      });
      yield* db.chatImportPerson.updateMany({
        where: { importId: IMPORT_ID, sourceUserId: "UNEW" },
        data: { inviteDecision: "skip" },
      });
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { peopleConfirmedAt: new Date() },
      });
      yield* upsertSnapshotPeople({
        importId: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        people: [
          person({
            sourceUserId: "UNEW",
            displayName: "New Name",
            username: "newname",
            email: "new@slack-import.test",
          }),
        ],
      });

      const people = yield* loadPeople;

      expect(people.get("UNEW")).toMatchObject({
        displayName: "New Name",
        username: "newname",
        inviteDecision: "skip",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes 2,000 people and their contacts in one statement each", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;

      const executeRaw = vi.spyOn(db, "$executeRaw");
      const personUpsert = vi.spyOn(db.chatImportPerson, "upsert");
      const contactUpsert = vi.spyOn(db.chatImportPersonContact, "upsert");
      const upserted = yield* upsertSnapshotPeople({
        importId: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        people: Array.makeBy(2000, (index) =>
          person({
            sourceUserId: `U${index.toString().padStart(5, "0")}`,
            displayName: `O'Brien "${index}", {team} \\`,
            email: index % 2 === 0 ? `person-${index}@slack-import.test` : null,
          }),
        ),
      });
      const people = yield* loadPeople;

      expect(upserted).toBe(2000);
      expect(executeRaw).toHaveBeenCalledTimes(2);
      expect(personUpsert).not.toHaveBeenCalled();
      expect(contactUpsert).not.toHaveBeenCalled();
      expect(people.size).toBe(2000);
      expect(new Set(Array.map([...people.values()], ({ id }) => id)).size).toBe(2000);
      expect(people.get("U00010")).toMatchObject({
        displayName: `O'Brien "10", {team} \\`,
        inviteDecision: "invite",
        inviteStatus: "notInvited",
        isPlaceholder: false,
        contact: { email: "person-10@slack-import.test" },
      });
      expect(people.get("U00011")).toMatchObject({
        inviteDecision: "skip",
        contact: { email: null },
      });

      executeRaw.mockRestore();
      personUpsert.mockRestore();
      contactUpsert.mockRestore();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("refreshes profiles and placeholders without clobbering a known email", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* upsertSnapshotPeople({
        importId: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        people: [
          person({
            sourceUserId: "UNEW",
            displayName: "New",
            email: "new@slack-import.test",
            avatarUrl: "https://avatars.slack-edge.com/new.png",
            tz: "Europe/Dublin",
          }),
        ],
      });
      yield* ensurePlaceholderPeople({
        importId: IMPORT_ID,
        people: [
          {
            sourceUserId: "UGHOST",
            displayName: "",
            username: null,
            realName: "Ghost",
            avatarUrl: null,
            isBot: false,
            teamId: null,
          },
        ],
      });

      const first = yield* loadPeople;

      yield* upsertSnapshotPeople({
        importId: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        people: [
          person({ sourceUserId: "UNEW", displayName: "Renamed", isAdmin: true }),
          person({
            sourceUserId: "UGHOST",
            displayName: "Ghost",
            email: "Ghost@Slack-Import.test",
          }),
        ],
      });

      const second = yield* loadPeople;

      expect(second.get("UNEW")).toMatchObject({
        id: first.get("UNEW")?.id,
        displayName: "Renamed",
        avatarUrl: null,
        tz: null,
        isAdmin: true,
        inviteDecision: "skip",
        contact: { email: "new@slack-import.test" },
      });
      expect(second.get("UGHOST")).toMatchObject({
        id: first.get("UGHOST")?.id,
        displayName: "Ghost",
        isPlaceholder: false,
        inviteDecision: "invite",
        contact: { email: "ghost@slack-import.test" },
      });
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("ensurePlaceholderPeople", () => {
  it.effect("creates placeholders once and returns every person id", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* upsertSnapshotPeople({
        importId: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        people: [
          person({ sourceUserId: "UKNOWN", teamId: "THOME", email: "known@slack-import.test" }),
        ],
      });

      const authors = [
        {
          sourceUserId: "UKNOWN",
          teamId: null,
          displayName: "Known",
          username: null,
          realName: "",
          avatarUrl: null,
          isBot: false,
        },
        {
          sourceUserId: "UGHOST",
          teamId: "TPARTNER",
          displayName: "",
          username: "ghostwriter",
          realName: "Ghost Writer",
          avatarUrl: null,
          isBot: false,
        },
        {
          sourceUserId: "BPAGER",
          teamId: null,
          displayName: "PagerDuty",
          username: null,
          realName: "",
          avatarUrl: "https://avatars.slack-edge.com/pagerduty.png",
          isBot: true,
        },
      ];
      const first = yield* ensurePlaceholderPeople({ importId: IMPORT_ID, people: authors });
      const second = yield* ensurePlaceholderPeople({ importId: IMPORT_ID, people: authors });
      const empty = yield* ensurePlaceholderPeople({ importId: IMPORT_ID, people: [] });
      const people = yield* loadPeople;

      expect([...first.keys()].sort()).toEqual(["BPAGER", "UGHOST", "UKNOWN"]);
      expect(second).toEqual(first);
      expect(empty.size).toBe(0);
      expect(people.get("UKNOWN")).toMatchObject({
        isPlaceholder: false,
        sourceWorkspaceId: "THOME",
      });
      expect(people.get("UGHOST")).toMatchObject({
        isPlaceholder: true,
        sourceWorkspaceId: "TPARTNER",
        displayName: "Ghost Writer",
        username: "ghostwriter",
        inviteDecision: "skip",
        isBot: false,
      });
      expect(people.get("BPAGER")).toMatchObject({
        isPlaceholder: true,
        isBot: true,
        displayName: "PagerDuty",
        avatarUrl: "https://avatars.slack-edge.com/pagerduty.png",
        inviteDecision: "excluded",
      });
    }).pipe(Effect.provide(testLayer)),
  );
});

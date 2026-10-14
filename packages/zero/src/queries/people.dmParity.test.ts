import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { sortedCallPair } from "#queries/calls";
import { personQueries } from "#queries/people";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const args = { personId: FABIA_MEMBER_ID, dir: "backward", limit: 50, start: null } as const;

const at = (second: number) => new Date(Date.UTC(2100, 0, 1, 0, 0, second));

const seedThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { dmMemberAId, dmMemberBId } = sortedCallPair(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);
  yield* db.call.create({
    data: {
      id: "call-parity",
      organizationId: REINTERSECT_ORG_ID,
      createdById: BRUNO_MEMBER_ID,
      shareToken: "call-parity-share",
      roomName: "call-parity-room",
      dmMemberAId,
      dmMemberBId,
    },
  });
  yield* db.memberChatMessage.createMany({
    data: [
      {
        id: "dm-parity-target",
        fromMemberId: FABIA_MEMBER_ID,
        toMemberId: BRUNO_MEMBER_ID,
        createdAt: at(0),
      },
      {
        id: "dm-parity-elsewhere",
        fromMemberId: AUSTIN_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        createdAt: at(1),
      },
      {
        id: "dm-parity-reply",
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        replyToMessageId: "dm-parity-target",
        createdAt: at(2),
      },
      {
        id: "dm-parity-leak",
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        replyToMessageId: "dm-parity-elsewhere",
        createdAt: at(3),
      },
      {
        id: "dm-parity-call",
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        kind: "call" as const,
        callId: "call-parity",
        systemData: { type: "call", phase: "ended" },
        createdAt: at(4),
      },
      {
        id: "dm-parity-agent",
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: FABIA_MEMBER_ID,
        kind: "agent" as const,
        systemData: { type: "agent", turnId: "turn-parity" },
        createdAt: at(5),
      },
    ].map((message) => ({ ...message, content: validParagraphContent })),
  });
  yield* db.fileUpload.createMany({
    data: [
      { id: "dm-parity-photo", status: "Uploaded" as const, createdAt: at(5) },
      { id: "dm-parity-removed", status: "MarkedForDeletion" as const, createdAt: at(6) },
    ].map((upload) => ({
      ...upload,
      fileName: `${upload.id}.png`,
      mimeType: "image/png",
      fileSize: 10,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `org/files/${upload.id}`,
      uploadLocation: "Message" as const,
      locationId: "dm-parity-reply",
      memberChatMessageId: "dm-parity-reply",
    })),
  });
});

describe("people DM parity relations", () => {
  it.effect("returns the reply target with its author and only uploaded attachments", () =>
    Effect.gen(function* () {
      yield* seedThread;

      const rows = yield* runZQL(personQueries.messagesPaginated.fn({ args, ctx }));
      const reply = rows.find(({ id }) => id === "dm-parity-reply");

      expect(reply?.replyToMessage?.id).toBe("dm-parity-target");
      expect(reply?.replyToMessage?.fromMember?.user?.id).toBe(FABIA_USER_ID);
      expect(reply?.attachments.map(({ id }) => id)).toEqual(["dm-parity-photo"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("never returns a reply target from outside the pair", () =>
    Effect.gen(function* () {
      yield* seedThread;

      const rows = yield* runZQL(personQueries.messagesPaginated.fn({ args, ctx }));
      const leak = rows.find(({ id }) => id === "dm-parity-leak");

      expect(leak?.replyToMessageId).toBe("dm-parity-elsewhere");
      expect(leak?.replyToMessage ?? null).toBeNull();
      expect(rows.some(({ id }) => id === "dm-parity-elsewhere")).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("carries call rows with their kind and system data", () =>
    Effect.gen(function* () {
      yield* seedThread;

      const row = yield* runZQL(
        personQueries.oneSingularMessage.fn({
          args: { id: "dm-parity-call", personId: FABIA_MEMBER_ID },
          ctx,
        }),
      );

      expect(row).toMatchObject({
        kind: "call",
        callId: "call-parity",
        systemData: { type: "call", phase: "ended" },
        attachments: [],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("carries agent rows with their kind and system data", () =>
    Effect.gen(function* () {
      yield* seedThread;

      const row = yield* runZQL(
        personQueries.oneSingularMessage.fn({
          args: { id: "dm-parity-agent", personId: FABIA_MEMBER_ID },
          ctx,
        }),
      );

      expect(row).toMatchObject({
        kind: "agent",
        callId: null,
        systemData: { type: "agent", turnId: "turn-parity" },
        attachments: [],
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

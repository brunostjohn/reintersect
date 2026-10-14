import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  chatMessagePath,
  getMessagePermalink,
  getPersonPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import {
  FollowUpActivitySource,
  MoveRequestActivitySource,
  PromiseActivitySource,
} from "#notifications/activitySources";
import { DmExtrasActivitySourcesLive } from "./activitySources.ts";
import { PROMISE_PROMPT_VERSION } from "./constants.ts";

const QUESTION = "Which venue did you book for the offsite?";

const DUE_AT = new Date("2026-10-16T17:00:00.000Z");

const testLayer = DmExtrasActivitySourcesLive.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const chatMessageUrl = (messageId: string) =>
  new URL(chatMessagePath({ teamSlug: "all-hands", messageId }), appUrl).toString();

const seedConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.create({
    data: {
      id: "dm-question",
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      content: textDocument(QUESTION),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: "chat-question",
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      content: textDocument("Can someone review the pricing copy?"),
    },
  });
});

interface PromiseSeed {
  readonly key: string;
  readonly ownerMemberId: string;
  readonly dueAt: Date | null;
  readonly source: "dm" | "circleChat";
}

const seedPromise = Effect.fn("test.seedPromise")(function* ({
  key,
  ownerMemberId,
  dueAt,
  source,
}: PromiseSeed) {
  const db = yield* PrismaService;

  const { id } = yield* db.memberPromise.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      ownerMemberId,
      text: "Send the venue shortlist",
      dueAt,
      source,
      sourceKey: `${source}:${key}:0`,
      ...(source === "dm"
        ? {
            dmMessageId: "dm-question",
            pairMemberAId: BRUNO_MEMBER_ID,
            pairMemberBId: FABIA_MEMBER_ID,
          }
        : { chatMessageId: "chat-question", teamId: ALL_HANDS_TEAM_ID }),
      confidence: 0.9,
      extractorVersion: PROMISE_PROMPT_VERSION,
    },
    select: { id: true },
  });

  return id;
});

interface FollowUpSeed {
  readonly id: string;
  readonly kind: "noReplyBy" | "remindMe";
  readonly status: "pending" | "fired" | "answered" | "cancelled";
  readonly on: "dm" | "chat";
}

const seedFollowUp = Effect.fn("test.seedFollowUp")(function* ({
  id,
  kind,
  status,
  on,
}: FollowUpSeed) {
  const db = yield* PrismaService;

  yield* db.followUp.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      kind,
      status,
      dueAt: DUE_AT,
      ...(on === "dm"
        ? { dmMessageId: "dm-question", partnerMemberId: FABIA_MEMBER_ID }
        : { chatMessageId: "chat-question", teamId: ALL_HANDS_TEAM_ID }),
    },
  });
});

describe("PromiseActivitySource", () => {
  it.effect(
    "loads dated promises with a link back to where they were made",
    () =>
      Effect.gen(function* () {
        const source = yield* PromiseActivitySource;

        yield* seedConversation;

        const undated = yield* seedPromise({
          key: "undated",
          ownerMemberId: FABIA_MEMBER_ID,
          dueAt: null,
          source: "dm",
        });
        const dm = yield* seedPromise({
          key: "dated",
          ownerMemberId: FABIA_MEMBER_ID,
          dueAt: DUE_AT,
          source: "dm",
        });
        const chat = yield* seedPromise({
          key: "chat",
          ownerMemberId: BRUNO_MEMBER_ID,
          dueAt: DUE_AT,
          source: "circleChat",
        });

        expect(yield* source.load(undated)).toStrictEqual(Option.none());
        expect(yield* source.load("missing-promise")).toStrictEqual(Option.none());
        expect(yield* source.load(dm)).toStrictEqual(
          Option.some({
            ownerMemberId: FABIA_MEMBER_ID,
            text: "Send the venue shortlist",
            dueAt: DUE_AT,
            timeZone: null,
            status: "open",
            redirectUrl: getMessagePermalink({
              origin: appUrl,
              personId: BRUNO_MEMBER_ID,
              messageId: "dm-question",
            }),
          }),
        );
        expect(
          Option.map(yield* source.load(chat), ({ redirectUrl }) => redirectUrl),
        ).toStrictEqual(Option.some(chatMessageUrl("chat-question")));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("MoveRequestActivitySource", () => {
  it.effect(
    "loads who asked, which circle and where the request stands",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const source = yield* MoveRequestActivitySource;

        yield* seedConversation;

        const { id } = yield* db.dmMoveRequest.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            requesterMemberId: BRUNO_MEMBER_ID,
            partnerMemberId: FABIA_MEMBER_ID,
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: ["dm-question"],
            title: "Offsite venue",
            preview: {},
          },
          select: { id: true },
        });

        expect(yield* source.load(id)).toStrictEqual(
          Option.some({
            approverMemberId: FABIA_MEMBER_ID,
            requesterMemberId: BRUNO_MEMBER_ID,
            requesterFirstName: "Bruno",
            circleName: "All Hands",
            status: "pending",
            redirectUrl: getPersonPermalink({ origin: appUrl, personId: BRUNO_MEMBER_ID }),
          }),
        );

        yield* db.dmMoveRequest.update({ where: { id }, data: { status: "approved" } });

        expect(Option.map(yield* source.load(id), ({ status }) => status)).toStrictEqual(
          Option.some("approved"),
        );
        expect(yield* source.load("missing-move-request")).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("FollowUpActivitySource", () => {
  it.effect(
    "names the DM partner and reads a fired follow-up as pending and an answered one as done",
    () =>
      Effect.gen(function* () {
        const source = yield* FollowUpActivitySource;

        yield* seedConversation;
        yield* seedFollowUp({ id: "fu-fired", kind: "noReplyBy", status: "fired", on: "dm" });
        yield* seedFollowUp({ id: "fu-answered", kind: "noReplyBy", status: "answered", on: "dm" });
        yield* seedFollowUp({
          id: "fu-cancelled",
          kind: "noReplyBy",
          status: "cancelled",
          on: "dm",
        });

        expect(yield* source.load("fu-fired")).toStrictEqual(
          Option.some({
            ownerMemberId: BRUNO_MEMBER_ID,
            kind: "noReplyBy",
            subject: {
              kind: "dm",
              partnerMemberId: FABIA_MEMBER_ID,
              partnerFirstName: "Fabia",
              messageId: "dm-question",
            },
            status: "pending",
            text: QUESTION,
            redirectUrl: getMessagePermalink({
              origin: appUrl,
              personId: FABIA_MEMBER_ID,
              messageId: "dm-question",
            }),
          }),
        );
        expect(Option.map(yield* source.load("fu-answered"), ({ status }) => status)).toStrictEqual(
          Option.some("done"),
        );
        expect(
          Option.map(yield* source.load("fu-cancelled"), ({ status }) => status),
        ).toStrictEqual(Option.some("cancelled"));
        expect(yield* source.load("missing-follow-up")).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "points a circle chat follow-up at the message in its circle",
    () =>
      Effect.gen(function* () {
        const source = yield* FollowUpActivitySource;

        yield* seedConversation;
        yield* seedFollowUp({ id: "fu-chat", kind: "remindMe", status: "pending", on: "chat" });

        expect(yield* source.load("fu-chat")).toStrictEqual(
          Option.some({
            ownerMemberId: BRUNO_MEMBER_ID,
            kind: "remindMe",
            subject: {
              kind: "chat",
              circleId: ALL_HANDS_TEAM_ID,
              postId: null,
              messageId: "chat-question",
            },
            status: "pending",
            text: "Can someone review the pricing copy?",
            redirectUrl: chatMessageUrl("chat-question"),
          }),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

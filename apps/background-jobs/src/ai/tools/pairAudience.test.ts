import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { webRef } from "@reintersect/effect/schema";
import { AnalyticsService, CurrentUser, MeilisearchService } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order } from "effect";
import { vi } from "vitest";
import { loadAccessibleAsset } from "#assets/accessibleAsset";
import { seedCall } from "#calls/callTestFixtures";
import { loadPairCallLines } from "#dmExtras/agent/room";
import { sharedCircleIds } from "#dmExtras/agent/sharedCircles";
import { pairFromMembers } from "#dmExtras/pair";
import { ReintersectSearch } from "#services/reintersectSearch/service";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { searchResultId } from "#testFixtures/searchResults";
import { seedWebPage, webPageToolLayer } from "#testFixtures/webPages";
import { Audience, ToolAudience } from "./audience";
import { FindInLinkLive } from "./findInLink";
import { GetCallLive } from "./getCall";
import { GetCallsLive } from "./getCalls";
import { GetCirclesLive } from "./getCircles";
import { GetConversationsLive } from "./getConversations";
import { ListCircleBookmarksLive } from "./listCircleBookmarks";
import { ReadCallChatLive } from "./readCallChat";
import { ReadCallTranscriptLive } from "./readCallTranscript";
import { ReadConversationLive } from "./readConversationLive";
import { ViewLinkLive } from "./viewLink";

const TEST_TIMEOUT = { timeout: 60_000 };

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const PAIR = pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID);

const PAIR_MEMBER_IDS = [PAIR.memberAId, PAIR.memberBId] as const;

const ONE_SIDED_CIRCLE_IDS = [BRUNO_TEAM_ID, FRENS_TEAM_ID, FABIA_TEAM_ID, AUSTIN_TEAM_ID];

const FRENS_POST_ID = testPostId(0);

const SOURCE_MESSAGE_ID = "pair-source-message";

const TOOL_SERVICES = Layer.mergeAll(
  MemorySchedulingNoop,
  Layer.succeed(AnalyticsService, { forSubject: () => ({ capture: () => Effect.void }) } as never),
);

const seededDatabase = () => Layer.merge(createAllDbsLayer({ seed: true }), TOOL_SERVICES);

const pairAudience = Effect.map(sharedCircleIds(PAIR), (allowedCircleIds) =>
  Audience.Pair({
    memberIds: PAIR_MEMBER_IDS,
    allowedCircleIds,
    sourceMessageId: SOURCE_MESSAGE_ID,
  }),
);

const inPair =
  (subject: typeof BRUNO) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(pairAudience, (audience) =>
      effect.pipe(
        Effect.provideService(ToolAudience, audience),
        Effect.provideService(CurrentUser, subject),
      ),
    );

const asCaller =
  (subject: typeof BRUNO) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, CurrentUser, subject);

const sorted = (ids: ReadonlyArray<string>) => Array.sort(ids, Order.string);

const refusal = <E extends { readonly _tag: string; readonly message: string }>(
  error: E,
  id: string,
) => ({ _tag: error._tag, message: error.message.replaceAll(id, "<id>") });

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("the circles a pair shares", () => {
  it.effect(
    "are the circles both people are active members of, and nothing one of them holds alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const shared = yield* sharedCircleIds(PAIR);

        expect(shared).toContain(ALL_HANDS_TEAM_ID);
        expect(Array.intersection(shared, ONE_SIDED_CIRCLE_IDS)).toStrictEqual([]);

        yield* db.teamMember.update({
          where: { teamId_memberId: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID } },
          data: { disabled: true },
        });

        expect(yield* sharedCircleIds(PAIR)).not.toContain(ALL_HANDS_TEAM_ID);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

describe("read tools under a pair audience", () => {
  it.effect(
    "GetCircles lists the same shared circles whichever of the two asks",
    () =>
      Effect.gen(function* () {
        const shared = sorted(yield* sharedCircleIds(PAIR));
        const circlesFor = (subject: typeof BRUNO) =>
          GetCirclesLive().pipe(
            inPair(subject),
            Effect.map(({ circles }) => sorted(Array.map(circles, ({ id }) => id))),
          );

        expect(yield* circlesFor(BRUNO)).toStrictEqual(shared);
        expect(yield* circlesFor(FABIA)).toStrictEqual(shared);
        expect((yield* GetCirclesLive().pipe(asCaller(BRUNO))).circles.map(({ id }) => id)).toEqual(
          expect.arrayContaining([BRUNO_TEAM_ID, FRENS_TEAM_ID]),
        );
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "GetCircles still refuses a one-sided circle when the allowed list wrongly names it",
    () =>
      Effect.gen(function* () {
        const shared = sorted(yield* sharedCircleIds(PAIR));
        const tooWide = Audience.Pair({
          memberIds: PAIR_MEMBER_IDS,
          allowedCircleIds: [...shared, ...ONE_SIDED_CIRCLE_IDS],
          sourceMessageId: SOURCE_MESSAGE_ID,
        });
        const circlesFor = (subject: typeof BRUNO) =>
          GetCirclesLive().pipe(
            Effect.provideService(ToolAudience, tooWide),
            Effect.provideService(CurrentUser, subject),
            Effect.map(({ circles }) => sorted(Array.map(circles, ({ id }) => id))),
          );

        expect(yield* circlesFor(BRUNO)).toStrictEqual(shared);
        expect(yield* circlesFor(FABIA)).toStrictEqual(shared);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "ReadConversations lists shared circles only and rejects a cursor from a one-sided circle",
    () =>
      Effect.gen(function* () {
        const list = (input: Parameters<typeof GetConversationsLive>[0]) =>
          GetConversationsLive(input).pipe(inPair(BRUNO));

        const shared = yield* sharedCircleIds(PAIR);
        const { conversations } = yield* list({ limit: 50 });
        const frens = yield* list({ circleIds: [FRENS_TEAM_ID] });
        const outsideCursor = yield* Effect.flip(list({ cursor: FRENS_POST_ID }));
        const missingCursor = yield* Effect.flip(list({ cursor: "missing-conversation" }));

        expect(conversations).not.toHaveLength(0);
        expect(Array.every(conversations, ({ circle }) => Array.contains(shared, circle.id))).toBe(
          true,
        );
        expect(frens.conversations).toHaveLength(0);
        expect(outsideCursor.message).toBe(missingCursor.message);
        expect(
          (yield* GetConversationsLive({ circleIds: [FRENS_TEAM_ID] }).pipe(asCaller(BRUNO)))
            .conversations,
        ).not.toHaveLength(0);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "ReadConversation refuses each person's one-sided circle exactly like a missing id",
    () =>
      Effect.gen(function* () {
        const open = (conversationId: string) =>
          ReadConversationLive({ conversationId, position: { kind: "latest" }, limit: 1 });
        const refused = (conversationId: string, subject: typeof BRUNO) =>
          Effect.flip(open(conversationId).pipe(inPair(subject))).pipe(
            Effect.map((error) => refusal(error, conversationId)),
          );

        const shared = yield* open(ALL_HANDS_DISCUSSION_POST_ID).pipe(inPair(BRUNO));
        const sharedForFabia = yield* open(ALL_HANDS_DISCUSSION_POST_ID).pipe(inPair(FABIA));
        const brunoOnly = yield* refused(FRENS_POST_ID, BRUNO);
        const fabiaOnly = yield* refused(FABIA_ONLY_MENTION_VISUAL_POST_ID, FABIA);
        const fabiaOnlyAskedByBruno = yield* refused(FABIA_ONLY_MENTION_VISUAL_POST_ID, BRUNO);
        const missing = yield* refused("missing-conversation", BRUNO);

        expect(shared.id).toBe(ALL_HANDS_DISCUSSION_POST_ID);
        expect(sharedForFabia.id).toBe(ALL_HANDS_DISCUSSION_POST_ID);
        expect(brunoOnly).toStrictEqual(missing);
        expect(fabiaOnly).toStrictEqual(missing);
        expect(fabiaOnlyAskedByBruno).toStrictEqual(missing);
        expect((yield* open(FRENS_POST_ID).pipe(asCaller(BRUNO))).id).toBe(FRENS_POST_ID);
        expect((yield* open(FABIA_ONLY_MENTION_VISUAL_POST_ID).pipe(asCaller(FABIA))).id).toBe(
          FABIA_ONLY_MENTION_VISUAL_POST_ID,
        );
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "ListCircleBookmarks refuses a one-sided circle exactly like a missing one",
    () =>
      Effect.gen(function* () {
        const list = (circleId: string) => ListCircleBookmarksLive({ circleId });

        const refused = (circleId: string) =>
          Effect.flip(list(circleId).pipe(inPair(BRUNO))).pipe(
            Effect.map((error) => refusal(error, circleId)),
          );

        const allowed = yield* list(ALL_HANDS_TEAM_ID).pipe(inPair(BRUNO));

        expect(allowed.circle.id).toBe(ALL_HANDS_TEAM_ID);
        expect(yield* refused(BRUNO_TEAM_ID)).toStrictEqual(yield* refused("missing-circle"));
        expect((yield* list(BRUNO_TEAM_ID).pipe(asCaller(BRUNO))).bookmarks).not.toHaveLength(0);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

const SHARED_CALL_ID = "pair-shared-call";

const ONE_SIDED_CALL_ID = "pair-one-sided-call";

const seedOneSidedCall = Effect.flatMap(PrismaService, (db) =>
  db.call.create({
    data: {
      id: ONE_SIDED_CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: FRENS_TEAM_ID,
      postId: FRENS_POST_ID,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      processingStatus: "ready",
      shareToken: `${ONE_SIDED_CALL_ID}-share`,
      roomName: `call_${ONE_SIDED_CALL_ID}`,
    },
  }),
);

describe("call tools under a pair audience", () => {
  it.live(
    "read a call held in a shared circle and hide one held in a one-sided circle",
    () =>
      Effect.gen(function* () {
        yield* seedCall({ callId: SHARED_CALL_ID, processingStatus: "ready" });
        yield* seedOneSidedCall;

        const hidden = (callId: string) =>
          Effect.all([
            Effect.flip(GetCallLive({ callId }).pipe(inPair(BRUNO))),
            Effect.flip(ReadCallTranscriptLive({ callId }).pipe(inPair(BRUNO))),
            Effect.flip(ReadCallChatLive({ callId }).pipe(inPair(BRUNO))),
          ]).pipe(Effect.map(Array.map((error) => refusal(error, callId))));

        const callsIn = (conversationId: string) =>
          GetCallsLive({ conversationId }).pipe(inPair(BRUNO));

        const listed = yield* callsIn(`${SHARED_CALL_ID}-post`);
        const opened = yield* GetCallLive({ callId: SHARED_CALL_ID }).pipe(inPair(FABIA));
        const outsideList = yield* Effect.flip(callsIn(FRENS_POST_ID));

        expect(listed.text).toContain(SHARED_CALL_ID);
        expect(opened.text).toContain(SHARED_CALL_ID);
        expect(outsideList._tag).toBe("ConversationNotFoundError");
        expect(yield* hidden(ONE_SIDED_CALL_ID)).toStrictEqual(yield* hidden("missing-call"));
        expect(
          (yield* GetCallLive({ callId: ONE_SIDED_CALL_ID }).pipe(asCaller(BRUNO))).text,
        ).toContain(ONE_SIDED_CALL_ID);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

const PAIR_CALL_ID = "pair-direct-call";

const OTHER_DIRECT_CALL_ID = "pair-other-direct-call";

const BRUNO_AND_AUSTIN = pairFromMembers(BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, REINTERSECT_ORG_ID);

const seedDirectCall = (id: string, memberIds: readonly [string, string]) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        dmMemberAId: memberIds[0],
        dmMemberBId: memberIds[1],
        createdById: BRUNO_MEMBER_ID,
        status: "ended",
        processingStatus: "ready",
        shareToken: `${id}-share`,
        roomName: `call_${id}`,
      },
    }),
  );

describe("the pair's own calls under a pair audience", () => {
  it.live(
    "are read by either of the two, linked to the other person's page, and hide anyone else's",
    () =>
      Effect.gen(function* () {
        yield* seedDirectCall(PAIR_CALL_ID, PAIR_MEMBER_IDS);
        yield* seedDirectCall(OTHER_DIRECT_CALL_ID, [
          BRUNO_AND_AUSTIN.memberAId,
          BRUNO_AND_AUSTIN.memberBId,
        ]);

        const hidden = (callId: string) =>
          Effect.all([
            Effect.flip(GetCallLive({ callId }).pipe(inPair(BRUNO))),
            Effect.flip(ReadCallTranscriptLive({ callId }).pipe(inPair(BRUNO))),
            Effect.flip(ReadCallChatLive({ callId }).pipe(inPair(BRUNO))),
          ]).pipe(Effect.map(Array.map((error) => refusal(error, callId))));

        const forBruno = yield* GetCallLive({ callId: PAIR_CALL_ID }).pipe(inPair(BRUNO));
        const forFabia = yield* GetCallLive({ callId: PAIR_CALL_ID }).pipe(inPair(FABIA));
        const chat = yield* ReadCallChatLive({ callId: PAIR_CALL_ID }).pipe(inPair(FABIA));

        expect(forBruno.text).toContain(`Call id ${PAIR_CALL_ID} in a direct conversation`);
        expect(forBruno.text).toContain(`/people/${FABIA_MEMBER_ID}/call/${PAIR_CALL_ID}/summary`);
        expect(forFabia.text).toContain(`/people/${BRUNO_MEMBER_ID}/call/${PAIR_CALL_ID}/summary`);
        expect(chat.text).toContain(PAIR_CALL_ID);
        expect(yield* hidden(OTHER_DIRECT_CALL_ID)).toStrictEqual(yield* hidden("missing-call"));
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.live(
    "stay out of reach of a person's own agent chats and of a circle turn",
    () =>
      Effect.gen(function* () {
        yield* seedDirectCall(PAIR_CALL_ID, PAIR_MEMBER_IDS);

        const inCircle = Audience.Circle({
          circleId: ALL_HANDS_TEAM_ID,
          allowedCircleIds: [ALL_HANDS_TEAM_ID],
          sourcePostId: ALL_HANDS_DISCUSSION_POST_ID,
          sourceReplyId: Option.none(),
        });
        const open = GetCallLive({ callId: PAIR_CALL_ID }).pipe(Effect.flip);
        const asBruno = yield* open.pipe(asCaller(BRUNO));
        const fromCircle = yield* open.pipe(
          Effect.provideService(ToolAudience, inCircle),
          Effect.provideService(CurrentUser, BRUNO),
        );
        const missing = yield* Effect.flip(
          GetCallLive({ callId: "missing-call" }).pipe(asCaller(BRUNO)),
        );

        expect(refusal(asBruno, PAIR_CALL_ID)).toStrictEqual(refusal(missing, "missing-call"));
        expect(refusal(fromCircle, PAIR_CALL_ID)).toStrictEqual(refusal(missing, "missing-call"));
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.live(
    "are listed for the direct conversation they were held in, and no other",
    () =>
      Effect.gen(function* () {
        yield* seedDirectCall(PAIR_CALL_ID, PAIR_MEMBER_IDS);
        yield* seedDirectCall(OTHER_DIRECT_CALL_ID, [
          BRUNO_AND_AUSTIN.memberAId,
          BRUNO_AND_AUSTIN.memberBId,
        ]);

        const lines = yield* loadPairCallLines({
          conversation: { memberIds: PAIR_MEMBER_IDS, organizationId: REINTERSECT_ORG_ID },
          viewer: BRUNO,
        });

        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain(`(call id ${PAIR_CALL_ID})`);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

const postHit = (id: string) => ({
  id,
  betterTitle: "A conversation",
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 0.9 },
});

interface FederatedRequest {
  readonly queries: ReadonlyArray<{ readonly filter?: string; readonly indexUid: string }>;
}

describe("SearchReintersect under a pair audience", () => {
  it.effect(
    "filters every index to the shared circles and drops hits from one-sided circles",
    () => {
      const federatedSearch = vi.fn((_request: FederatedRequest) =>
        Effect.succeed({
          hits: [
            postHit(ALL_HANDS_DISCUSSION_POST_ID),
            postHit(FRENS_POST_ID),
            postHit(FABIA_ONLY_MENTION_VISUAL_POST_ID),
          ],
        }),
      );
      const search = Effect.flatMap(ReintersectSearch, (service) =>
        service.search({ input: { query: "launch" }, subject: BRUNO }),
      ).pipe(
        Effect.provide(
          ReintersectSearch.DefaultWithoutDependencies.pipe(
            Layer.provide(Layer.succeed(MeilisearchService, { federatedSearch } as never)),
          ),
        ),
      );
      const filterFor = (indexUid: string) =>
        federatedSearch.mock.lastCall?.[0].queries.find((query) => query.indexUid === indexUid)
          ?.filter ?? "";

      return Effect.gen(function* () {
        const shared = yield* sharedCircleIds(PAIR);
        const circleBound = [
          "posts",
          "comments",
          "decisions",
          "importedMessages",
          "assets",
          "assetParts",
          "circles",
          "calls",
        ];

        const result = yield* search.pipe(inPair(BRUNO));

        expect(Array.map(result.results, searchResultId)).toStrictEqual([
          ALL_HANDS_DISCUSSION_POST_ID,
        ]);
        expect(
          Array.filter(
            circleBound,
            (indexUid) => !Array.every(shared, (id) => filterFor(indexUid).includes(`"${id}"`)),
          ),
        ).toStrictEqual([]);
        expect(filterFor("assets")).not.toContain("ownerMemberId");
        expect(filterFor("assets")).not.toContain("sharedWith");
        expect(filterFor("assetParts")).not.toContain("ownerMemberId");
        expect(filterFor("assetParts")).not.toContain("sharedWith");
        expect(
          Array.filter(
            federatedSearch.mock.lastCall?.[0].queries ?? [],
            ({ filter = "", indexUid }) =>
              indexUid !== "directMessages" &&
              Array.some([...ONE_SIDED_CIRCLE_IDS, BRUNO_MEMBER_ID, FABIA_MEMBER_ID], (id) =>
                filter.includes(id),
              ),
          ),
        ).toStrictEqual([]);
        expect(filterFor("directMessages")).toBe(
          `orgId = "${REINTERSECT_ORG_ID}" AND participantMemberIds = "${PAIR.memberAId}" AND participantMemberIds = "${PAIR.memberBId}"`,
        );

        const asBruno = yield* search.pipe(asCaller(BRUNO));

        expect(Array.map(asBruno.results, searchResultId)).toContain(FRENS_POST_ID);
        expect(
          Array.filter(
            federatedSearch.mock.lastCall?.[0].queries ?? [],
            ({ indexUid }) => indexUid === "directMessages",
          ),
        ).toStrictEqual([]);
      }).pipe(Effect.provide(seededDatabase()));
    },
    TEST_TIMEOUT,
  );
});

const upload = (id: string) => ({
  id,
  bucket: "attachments",
  fileName: `${id}.png`,
  fileSize: 24,
  memberId: BRUNO_MEMBER_ID,
  mimeType: "image/png",
  objectUrl: `${REINTERSECT_ORG_ID}/${id}.png`,
  status: "Uploaded" as const,
});

const FILES = {
  sharedPost: "pair-file-shared-post",
  oneSidedPost: "pair-file-one-sided-post",
  pairMessage: "pair-file-pair-message",
  otherMessage: "pair-file-other-message",
  unattached: "pair-file-unattached",
};

const seedFiles = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.createMany({
    data: [
      {
        id: "pair-dm-message",
        content: doc("The contract draft is attached."),
        fromMemberId: FABIA_MEMBER_ID,
        toMemberId: BRUNO_MEMBER_ID,
      },
      {
        id: "other-dm-message",
        content: doc("Only Austin should see this."),
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
      },
    ],
  });
  yield* db.fileUpload.createMany({
    data: [
      {
        ...upload(FILES.sharedPost),
        locationId: ALL_HANDS_DISCUSSION_POST_ID,
        uploadLocation: "Post",
      },
      { ...upload(FILES.oneSidedPost), locationId: FRENS_POST_ID, uploadLocation: "Post" },
      { ...upload(FILES.pairMessage), locationId: "pair-dm-message", uploadLocation: "Message" },
      { ...upload(FILES.otherMessage), locationId: "other-dm-message", uploadLocation: "Message" },
      { ...upload(FILES.unattached), uploadLocation: null },
    ],
  });
});

describe("attachments under a pair audience", () => {
  it.effect(
    "open from a shared circle and from this DM, and never from anywhere one of them holds alone",
    () =>
      Effect.gen(function* () {
        yield* seedFiles;

        const open = (assetId: string, subject: typeof BRUNO) =>
          loadAccessibleAsset(assetId).pipe(inPair(subject));
        const refused = (assetId: string, subject: typeof BRUNO) =>
          Effect.flip(open(assetId, subject)).pipe(Effect.map((error) => refusal(error, assetId)));
        const missing = yield* refused("missing-asset", BRUNO);

        expect((yield* open(FILES.sharedPost, BRUNO)).id).toBe(FILES.sharedPost);
        expect((yield* open(FILES.sharedPost, FABIA)).id).toBe(FILES.sharedPost);
        expect((yield* open(FILES.pairMessage, BRUNO)).id).toBe(FILES.pairMessage);
        expect((yield* open(FILES.pairMessage, FABIA)).id).toBe(FILES.pairMessage);
        expect(yield* refused(FILES.oneSidedPost, BRUNO)).toStrictEqual(missing);
        expect(yield* refused(FILES.otherMessage, BRUNO)).toStrictEqual(missing);
        expect(yield* refused(FILES.unattached, BRUNO)).toStrictEqual(missing);

        const asBruno = (assetId: string) => loadAccessibleAsset(assetId).pipe(asCaller(BRUNO));

        expect((yield* asBruno(FILES.oneSidedPost)).id).toBe(FILES.oneSidedPost);
        expect((yield* asBruno(FILES.otherMessage)).id).toBe(FILES.otherMessage);
        expect((yield* asBruno(FILES.unattached)).id).toBe(FILES.unattached);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

const SHARED_LINK = "https://example.com/shared-plan";

const ONE_SIDED_LINK = "https://example.com/one-sided-plan";

interface SeedLinkOptions {
  readonly url: string;
  readonly postId: string;
}

const seedSharedLink = Effect.fn("test.seedSharedLink")(function* ({
  url,
  postId,
}: SeedLinkOptions) {
  const db = yield* PrismaService;

  yield* seedWebPage({ url, title: "Plan", text: "Plan\nThe rollout starts on the sixth." });
  yield* db.referenceOccurrence.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: webRef(url),
      sourceKind: "post",
      sourceId: postId,
      postId,
      form: "link",
      position: 0,
    },
  });
});

const PAIR_LINK = "https://example.com/pair-plan";

const OTHER_PAIR_LINK = "https://example.com/other-pair-plan";

const OTHER_PAIR = pairFromMembers(FABIA_MEMBER_ID, AUSTIN_MEMBER_ID, REINTERSECT_ORG_ID);

interface SeedMessageLinkOptions {
  readonly url: string;
  readonly toMemberId: string;
  readonly uploadStaged?: boolean;
}

const seedMessageLink = Effect.fn("test.seedMessageLink")(function* ({
  url,
  toMemberId,
  uploadStaged = false,
}: SeedMessageLinkOptions) {
  const db = yield* PrismaService;

  yield* seedWebPage({ url, title: "Plan", text: "Plan\nThe rollout starts on the sixth." });

  const message = yield* db.memberChatMessage.create({
    data: { fromMemberId: BRUNO_MEMBER_ID, toMemberId, content: doc(url), uploadStaged },
  });

  yield* db.referenceOccurrence.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: webRef(url),
      sourceKind: "direct_message",
      sourceId: message.id,
      directMessageId: message.id,
      authorMemberId: BRUNO_MEMBER_ID,
      form: "link",
      position: 0,
    },
  });
});

describe("stored web pages under a pair audience", () => {
  it.effect(
    "open when the link sits in a shared circle and read as unshared when it sits anywhere else",
    () =>
      Effect.gen(function* () {
        yield* seedSharedLink({ url: SHARED_LINK, postId: ALL_HANDS_DISCUSSION_POST_ID });
        yield* seedSharedLink({ url: ONE_SIDED_LINK, postId: FRENS_POST_ID });
        yield* seedWebPage({
          url: "https://example.com/never-shared",
          text: "x",
          reference: false,
        });

        const view = (url: string) => ViewLinkLive({ url }).pipe(inPair(BRUNO));

        const viewed = yield* view(SHARED_LINK);
        const oneSided = yield* view(ONE_SIDED_LINK);
        const neverShared = yield* view("https://example.com/never-shared");
        const found = yield* FindInLinkLive({ url: ONE_SIDED_LINK, query: "rollout" }).pipe(
          inPair(BRUNO),
        );

        expect(viewed).toMatchObject({ delivery: "text" });
        expect(viewed.text).toContain("The rollout starts on the sixth.");
        expect(oneSided).toStrictEqual({ ...neverShared, url: ONE_SIDED_LINK });
        expect(oneSided.text).toBeUndefined();
        expect(found.matches).toStrictEqual([]);
        expect(found.note).toBe(neverShared.note);
        expect(yield* ViewLinkLive({ url: ONE_SIDED_LINK })).toMatchObject({ delivery: "text" });
      }).pipe(Effect.provide(webPageToolLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "open when the link was sent between the two people, and stay unshared for every other pair",
    () =>
      Effect.gen(function* () {
        yield* seedMessageLink({ url: PAIR_LINK, toMemberId: FABIA_MEMBER_ID });
        yield* seedMessageLink({ url: OTHER_PAIR_LINK, toMemberId: AUSTIN_MEMBER_ID });
        yield* seedWebPage({
          url: "https://example.com/never-shared",
          text: "x",
          reference: false,
        });

        const view = (url: string, subject: typeof BRUNO) =>
          ViewLinkLive({ url }).pipe(inPair(subject));
        const outsiders = Effect.map(sharedCircleIds(OTHER_PAIR), (allowedCircleIds) =>
          Audience.Pair({
            memberIds: [OTHER_PAIR.memberAId, OTHER_PAIR.memberBId],
            allowedCircleIds,
            sourceMessageId: SOURCE_MESSAGE_ID,
          }),
        );

        const forBruno = yield* view(PAIR_LINK, BRUNO);
        const forFabia = yield* view(PAIR_LINK, FABIA);
        const otherPairs = yield* view(OTHER_PAIR_LINK, BRUNO);
        const neverShared = yield* view("https://example.com/never-shared", BRUNO);
        const forOutsiders = yield* Effect.flatMap(outsiders, (audience) =>
          ViewLinkLive({ url: PAIR_LINK }).pipe(
            Effect.provideService(ToolAudience, audience),
            Effect.provideService(CurrentUser, FABIA),
          ),
        );
        const found = yield* FindInLinkLive({ url: OTHER_PAIR_LINK, query: "rollout" }).pipe(
          inPair(FABIA),
        );

        expect(forBruno.text).toContain("The rollout starts on the sixth.");
        expect(forFabia.text).toContain("The rollout starts on the sixth.");
        expect(otherPairs).toStrictEqual({ ...neverShared, url: OTHER_PAIR_LINK });
        expect(forOutsiders).toStrictEqual({ ...neverShared, url: PAIR_LINK });
        expect(found.matches).toStrictEqual([]);
        expect(found.note).toBe(neverShared.note);
      }).pipe(Effect.provide(webPageToolLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "stay unshared while the only message carrying the link is still uploading",
    () =>
      Effect.gen(function* () {
        yield* seedMessageLink({ url: PAIR_LINK, toMemberId: FABIA_MEMBER_ID, uploadStaged: true });
        yield* seedWebPage({
          url: "https://example.com/never-shared",
          text: "x",
          reference: false,
        });

        const view = (url: string) => ViewLinkLive({ url }).pipe(inPair(FABIA));

        const staged = yield* view(PAIR_LINK);
        const neverShared = yield* view("https://example.com/never-shared");

        expect(staged).toStrictEqual({ ...neverShared, url: PAIR_LINK });
        expect(staged.text).toBeUndefined();
      }).pipe(Effect.provide(webPageToolLayer())),
    TEST_TIMEOUT,
  );
});

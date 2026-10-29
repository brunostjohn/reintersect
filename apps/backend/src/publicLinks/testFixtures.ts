import type { ConnectViewResourcesSchema } from "@reintersect/effect/schema";
import type { PublicLinkMediaSchema, PublicPostPayloadSchema } from "@reintersect/effect/types";
import { RateLimiter } from "@effect/experimental";
import {
  HttpApi,
  HttpApiBuilder,
  HttpServer,
  HttpServerError,
  HttpServerRequest,
  HttpServerResponse,
} from "@effect/platform";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { scrubPassport } from "@reintersect/effect/publicLinks";
import { passportShareFixture } from "@reintersect/effect/test";
import { PublicPassportPayloadSchema } from "@reintersect/effect/types";
import { Effect, Layer, Option, Schema, Tuple } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { PublicLinksApi } from "#api";
import { StoryAccess } from "#collab/auth/access";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import {
  minutesAfterBase,
  paragraphDocument,
  seedPost,
  seedReply,
} from "#connect/viewTestFixtures";
import { writeCachedPassport } from "#passport/cache";
import { PublicLinksApiLive } from "./httpApi";

type PublicLinkMediaEncoded = typeof PublicLinkMediaSchema.Encoded;

export const createPublicLinksTestLayer = () =>
  Layer.mergeAll(
    AgentMemory.DefaultWithoutDependencies,
    StoryAccess.DefaultWithoutDependencies,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        createServerTestLayer({ seed: true }),
        RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
      ),
    ),
  );

const PublicLinksTestApi = HttpApiBuilder.api(HttpApi.make("Api").add(PublicLinksApi)).pipe(
  Layer.provide(PublicLinksApiLive),
  Layer.provideMerge(HttpApiBuilder.Router.Live),
  Layer.provideMerge(HttpApiBuilder.Middleware.layer),
);

export const sendPublicLinkRequest = Effect.fn("test.sendPublicLinkRequest")(function* (
  path: string,
  init: RequestInit = {},
) {
  const app = yield* HttpApiBuilder.httpApp.pipe(Effect.provide(PublicLinksTestApi));

  const response = yield* app.pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(new Request(`http://backend.test${path}`, init)),
    ),
    Effect.provide(HttpServer.layerContext),
    Effect.catchAllCause((cause) =>
      Effect.map(HttpServerError.causeResponse(cause), Tuple.getFirst),
    ),
  );

  return HttpServerResponse.toWeb(response);
}, Effect.scoped);

export const readPublicLinkJson = (path: string) =>
  Effect.flatMap(sendPublicLinkRequest(path), (web) =>
    Effect.promise(async () => ({ status: web.status, body: await web.json() })),
  );

export const EMPTY_RESOURCES = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
} satisfies typeof ConnectViewResourcesSchema.Encoded;

const memberAuthor = (id: string, name: string) => ({
  id,
  name,
  avatarUrl: null,
  kind: "member" as const,
  workspaceName: "Reintersect",
  peerKind: null,
});

interface ReplyRowOptions {
  readonly id: string;
  readonly sortPath: string;
  readonly author: ReturnType<typeof memberAuthor>;
  readonly text: string;
  readonly minutes: number;
}

const replyRow = ({ id, sortPath, author, text, minutes }: ReplyRowOptions) => ({
  kind: "reply" as const,
  id,
  author,
  content: paragraphDocument(text),
  createdAt: minutesAfterBase(minutes).toISOString(),
  editedAt: null,
  repliesToId: null,
  reactions: [],
  fileIds: [],
  sortPath,
  depth: 0 as const,
  rootReplyId: id,
});

const replyQuote = (author: ReturnType<typeof memberAuthor>, text: string) => ({
  visible: true as const,
  authorName: author.name,
  authorAvatarUrl: null,
  viewerPath: "/post/quoted",
  sourceKind: "reply" as const,
  content: paragraphDocument(text),
  createdAt: null,
  editedAt: null,
});

export const seedPostLink = Effect.fn("test.seedPostLink")(function* (
  media: ReadonlyArray<PublicLinkMediaEncoded> = [],
) {
  const db = yield* PrismaService;

  const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
  const post = yield* seedPost({
    teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Launch plan",
    createdAt: minutesAfterBase(0),
  });
  const doomed = yield* seedReply({
    postId: post.id,
    authorId: FABIA_MEMBER_ID,
    createdAt: minutesAfterBase(1),
    text: "Thursday works",
  });
  const kept = yield* seedReply({
    postId: post.id,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfterBase(2),
    text: "Booked the room",
  });
  const token = yield* generateShareToken;
  const bruno = memberAuthor(BRUNO_MEMBER_ID, "Bruno");
  const fabia = memberAuthor(FABIA_MEMBER_ID, "Fabia");
  const payload = {
    conversation: {
      id: post.id,
      title: "Launch plan",
      author: bruno,
      createdAt: minutesAfterBase(0).toISOString(),
      editedAt: null,
      lastActivityAt: minutesAfterBase(2).toISOString(),
      replyCount: 2,
      decision: null,
      reactions: [],
      content: paragraphDocument("Launch plan"),
      fileIds: [],
      callIds: [],
      participants: [fabia, bruno],
      resources: EMPTY_RESOURCES,
    },
    replies: {
      items: [
        replyRow({ ...doomed, author: fabia, text: "Thursday works", minutes: 1 }),
        replyRow({ ...kept, author: bruno, text: "Booked the room", minutes: 2 }),
      ],
      previousCursor: null,
      nextCursor: null,
      anchorId: null,
      resources: {
        ...EMPTY_RESOURCES,
        quotes: {
          [`reply:${doomed.id}`]: replyQuote(fabia, "Thursday works"),
          [`reply:${kept.id}`]: replyQuote(bruno, "Booked the room"),
        },
      },
    },
  } satisfies typeof PublicPostPayloadSchema.Encoded;

  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "post",
      token,
      teamId,
      postId: post.id,
      includeReplies: true,
      title: "Launch plan",
      createdById: FABIA_MEMBER_ID,
      snapshotAt: minutesAfterBase(3),
      snapshot: { create: { token, payload, media } },
    },
  });

  return {
    linkId: link.id,
    token,
    teamId,
    postId: post.id,
    doomedReplyId: doomed.id,
    keptReplyId: kept.id,
  };
});

export const PASSPORT_BEARER = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
} as const;

export const sharedPassport = passportShareFixture({
  bearerMemberId: PASSPORT_BEARER.memberId,
  memberId: BRUNO_MEMBER_ID,
});

export const cachePassportVerdict = (eligible: boolean) =>
  writeCachedPassport({
    subject: PASSPORT_BEARER,
    passport: eligible ? Option.some(sharedPassport) : Option.none(),
  });

export const seedPassportLink = Effect.fn("test.seedPassportLink")(function* (showPeople = false) {
  const db = yield* PrismaService;

  const token = yield* generateShareToken;
  const payload = yield* Schema.encode(PublicPassportPayloadSchema)({
    passport: scrubPassport(sharedPassport, { showPeople, salt: token }),
    showPeople,
  });
  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "passport",
      token,
      passportMemberId: PASSPORT_BEARER.memberId,
      includePeople: showPeople,
      title: sharedPassport.bearer.name,
      sourceCountAtSnapshot: sharedPassport.nodes.length,
      createdById: PASSPORT_BEARER.memberId,
      snapshotAt: minutesAfterBase(3),
      snapshot: { create: { token, payload, media: [] } },
    },
  });

  return { linkId: link.id, token };
});

import type {
  ConnectViewAuthor,
  ConnectViewReplyPage,
  ConnectViewReplyRow,
} from "@reintersect/effect/schema";
import type { PublicLink, PublicPostPayload } from "@reintersect/effect/types";
import type { LiveLink } from "./liveness";
import { StoredStoryPayloadSchema } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { resolveActorAvatarUrl } from "@reintersect/effect/services";
import {
  PublicChatConversationPayloadSchema,
  PublicChatMessagePayloadSchema,
  PublicChatPayloadSchema,
  PublicDecisionPayloadSchema,
  PublicPassportPayloadSchema,
  PublicPostPayloadSchema,
} from "@reintersect/effect/types";
import { actorIdentity } from "@reintersect/effect/utils";
import {
  Array,
  DateTime,
  Effect,
  HashSet,
  Match,
  Option,
  Order,
  pipe,
  Record,
  Schema,
} from "effect";
import { VIEW_PARTICIPANT_LIMIT } from "#connect/viewPeople";
import { workspaceLogoUrl } from "#connect/workspace";
import { DbError } from "#errors/index";
import { VISIBLE_MESSAGE_WHERE } from "#publicLinks/snapshot/chatRows";
import { requireCurrentSnapshot, resolveLiveLink } from "./liveness";
import { hideDeletedQuotes, quotedReplyIds } from "./liveQuotes";
import { hideInactivePassportPeople } from "./passportPeople";
import {
  chatConversationIds,
  chatMessageIds,
  pruneChatConversation,
  pruneChatMessage,
} from "./readChat";
import { honourStoryDeletes } from "./storyLiveRefs";
import { keptTurnResources } from "./turnResources";

const PublicLinkContentSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("post"), payload: PublicPostPayloadSchema }),
  Schema.Struct({ kind: Schema.Literal("decision"), payload: PublicDecisionPayloadSchema }),
  Schema.Struct({ kind: Schema.Literal("agentChat"), payload: PublicChatPayloadSchema }),
  Schema.Struct({ kind: Schema.Literal("passport"), payload: PublicPassportPayloadSchema }),
  Schema.Struct({ kind: Schema.Literal("chatMessage"), payload: PublicChatMessagePayloadSchema }),
  Schema.Struct({
    kind: Schema.Literal("chatConversation"),
    payload: PublicChatConversationPayloadSchema,
  }),
  Schema.Struct({ kind: Schema.Literal("story"), payload: StoredStoryPayloadSchema }),
);

type PublicLinkContent = typeof PublicLinkContentSchema.Type;

type ReplyPageItem = ConnectViewReplyPage["items"][number];

const isReplyRow = (item: ReplyPageItem): item is ConnectViewReplyRow => item.kind === "reply";

const byReplyCount = Order.combine(
  Order.mapInput(
    Order.reverse(Order.number),
    (rows: Array.NonEmptyReadonlyArray<ConnectViewReplyRow>) => rows.length,
  ),
  Order.mapInput(
    Order.string,
    (rows: Array.NonEmptyReadonlyArray<ConnectViewReplyRow>) => Array.headNonEmpty(rows).author.id,
  ),
);

const topParticipants = (rows: ReadonlyArray<ConnectViewReplyRow>) =>
  pipe(
    Record.values(Array.groupBy(rows, (row) => row.author.id)),
    Array.sort(byReplyCount),
    Array.take(VIEW_PARTICIPANT_LIMIT),
    Array.map((authored) => Array.headNonEmpty(authored).author),
  );

const postReplyIds = ({ conversation, replies }: PublicPostPayload) => [
  ...quotedReplyIds(conversation.resources),
  ...pipe(
    Option.fromNullable(replies),
    Option.map((page) => [
      ...Array.map(Array.filter(page.items, isReplyRow), ({ id }) => id),
      ...quotedReplyIds(page.resources),
    ]),
    Option.getOrElse(() => []),
  ),
];

const prunePost = (payload: PublicPostPayload, live: HashSet.HashSet<string>) => {
  const conversation = {
    ...payload.conversation,
    resources: hideDeletedQuotes(payload.conversation.resources, live),
  };

  return Option.match(Option.fromNullable(payload.replies), {
    onNone: () => ({ conversation, replies: null }),
    onSome: (page) => {
      const items = Array.filter(
        page.items,
        (item) => !isReplyRow(item) || HashSet.has(live, item.id),
      );
      const dropped = page.items.length - items.length;

      return {
        conversation:
          dropped === 0
            ? conversation
            : {
                ...conversation,
                replyCount: Math.max(0, conversation.replyCount - dropped),
                participants: topParticipants(Array.filter(items, isReplyRow)),
              },
        replies: { ...page, items, resources: hideDeletedQuotes(page.resources, live) },
      };
    },
  });
};

const liveIds = (rows: ReadonlyArray<{ readonly id: string }>) =>
  HashSet.fromIterable(Array.map(rows, ({ id }) => id));

const loadLiveReplyIds = Effect.fn("publicLinks.liveReplyIds")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const rows = yield* db.teamMessageBoardPostComment
    .findMany({ where: { id: { in: Array.dedupe(ids) } }, select: { id: true } })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to check the shared replies" })));

  return liveIds(rows);
});

interface FiledReplyIdsOptions {
  readonly ids: ReadonlyArray<string>;
  readonly postId: string | undefined;
}

const loadFiledReplyIds = Effect.fn("publicLinks.filedReplyIds")(function* ({
  ids,
  postId,
}: FiledReplyIdsOptions) {
  const db = yield* PrismaService;

  if (postId === undefined || !Array.isNonEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const rows = yield* db.teamMessageBoardPostComment
    .findMany({
      where: { id: { in: Array.dedupe(ids) }, postId, ...VISIBLE_MESSAGE_WHERE },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to check the shared replies" })));

  return liveIds(rows);
});

const loadLiveEventIds = Effect.fn("publicLinks.liveEventIds")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const rows = yield* db.memberAgentConversationEvent
    .findMany({ where: { id: { in: Array.dedupe(ids) } }, select: { id: true } })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to check the shared messages" })));

  return liveIds(rows);
});

interface HonourDeletesOptions {
  readonly content: PublicLinkContent;
  readonly link: Pick<LiveLink, "token" | "organizationId" | "post" | "story">;
}

const honourDeletes = Effect.fn("publicLinks.honourDeletes")(function* ({
  content,
  link,
}: HonourDeletesOptions) {
  return yield* Match.value(content).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ kind, payload }) =>
        Effect.map(loadLiveReplyIds(postReplyIds(payload)), (live) => ({
          kind,
          payload: prunePost(payload, live),
        })),
      decision: ({ kind, payload }) =>
        Effect.map(loadLiveReplyIds(quotedReplyIds(payload.resources)), (live) => ({
          kind,
          payload: { ...payload, resources: hideDeletedQuotes(payload.resources, live) },
        })),
      agentChat: ({ kind, payload }) =>
        Effect.map(loadLiveEventIds(Array.map(payload.turns, ({ id }) => id)), (live) => {
          const turns = Array.filter(payload.turns, ({ id }) => HashSet.has(live, id));

          return {
            kind,
            payload: { ...payload, turns, resources: keptTurnResources(turns, payload.resources) },
          };
        }),
      passport: ({ kind, payload }) =>
        Effect.map(
          hideInactivePassportPeople({
            passport: payload.passport,
            showPeople: payload.showPeople,
            organizationId: link.organizationId,
            salt: link.token,
          }),
          (passport) => ({ kind, payload: { ...payload, passport } }),
        ),
      chatMessage: ({ kind, payload }) =>
        Effect.map(loadLiveReplyIds(chatMessageIds(payload)), (live) => ({
          kind,
          payload: pruneChatMessage(payload, live),
        })),
      chatConversation: ({ kind, payload }) => {
        const ids = chatConversationIds(payload);

        return Effect.map(
          Effect.all([loadLiveReplyIds(ids), loadFiledReplyIds({ ids, postId: link.post?.id })], {
            concurrency: 2,
          }),
          ([live, filed]) => ({
            kind,
            payload: pruneChatConversation(payload, {
              live,
              filed,
              decisionRemoved: link.post?.currentDecisionId == null,
            }),
          }),
        );
      },
      story: ({ kind, payload }) =>
        Effect.map(
          honourStoryDeletes({ payload, organizationId: link.organizationId, story: link.story }),
          (story) => ({ kind, payload: story }),
        ),
    }),
  );
});

const sharerAuthor = Effect.fn("publicLinks.sharer")(function* (link: LiveLink) {
  const identity = actorIdentity({
    id: link.createdById,
    kind: "member",
    member: { id: link.createdById, userId: link.createdBy.userId, user: link.createdBy.user },
  });
  const avatarUrl = yield* resolveActorAvatarUrl({ avatar: identity.avatar, cdn: "apollo" }).pipe(
    Effect.catchTag("S3Error", (error) =>
      Effect.logWarning("Could not resolve the sharer avatar", error).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );

  return {
    id: identity.id,
    name: identity.name,
    avatarUrl: Option.getOrNull(avatarUrl),
    kind: "member",
    workspaceName: link.organization.name,
    peerKind: null,
  } satisfies ConnectViewAuthor;
});

const linkBase = Effect.fn("publicLinks.base")(function* (link: LiveLink) {
  const [logoUrl, sharer] = yield* Effect.all(
    [workspaceLogoUrl(link.organization.logo), sharerAuthor(link)],
    { concurrency: 2 },
  );

  return {
    link: {
      title: link.title,
      snapshotAt: DateTime.unsafeMake(link.snapshotAt),
      includeReplies: link.includeReplies,
    },
    workspace: { name: link.organization.name, logoUrl, seed: link.organizationId },
    circle: pipe(
      Option.fromNullable(link.post?.team ?? link.message?.team ?? link.story?.audienceTeam),
      Option.map(({ name, emoji }) => ({ name, emoji })),
      Option.getOrNull,
    ),
    sharer,
  };
});

export const readPublicLink = Effect.fn("publicLinks.read")(function* (token: string) {
  const db = yield* PrismaService;

  const link = yield* resolveLiveLink(token);
  const snapshot = yield* db.publicLinkSnapshot
    .findUnique({ where: { publicLinkId: link.id }, select: { token: true, payload: true } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the public link snapshot" })),
      Effect.flatMap((row) => requireCurrentSnapshot({ token, snapshot: row })),
    );
  const content = yield* Schema.decodeUnknown(PublicLinkContentSchema)({
    kind: link.kind,
    payload: snapshot.payload,
  }).pipe(
    Effect.tapErrorTag("ParseError", () =>
      Effect.logWarning("A public link snapshot no longer decodes", { publicLinkId: link.id }),
    ),
    Effect.catchTag("ParseError", () => Effect.fail(new PublicLinkUnavailableError())),
  );
  const [base, current] = yield* Effect.all([linkBase(link), honourDeletes({ content, link })], {
    concurrency: 2,
  });

  return { ...base, ...current } satisfies PublicLink;
});

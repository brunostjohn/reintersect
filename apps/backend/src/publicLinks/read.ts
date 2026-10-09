import type {
  ConnectViewAuthor,
  ConnectViewReplyPage,
  ConnectViewReplyRow,
  ConnectViewResources,
} from "@reintersect/effect/schema";
import type { PublicLink, PublicPostPayload } from "@reintersect/effect/types";
import type { LiveLink } from "./liveness";
import { PrismaService } from "@reintersect/database";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { resolveActorAvatarUrl } from "@reintersect/effect/services";
import {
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
import { requireCurrentSnapshot, resolveLiveLink } from "./liveness";
import { hideInactivePassportPeople } from "./passportPeople";

const PublicLinkContentSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("post"), payload: PublicPostPayloadSchema }),
  Schema.Struct({ kind: Schema.Literal("decision"), payload: PublicDecisionPayloadSchema }),
  Schema.Struct({ kind: Schema.Literal("agentChat"), payload: PublicChatPayloadSchema }),
  Schema.Struct({ kind: Schema.Literal("passport"), payload: PublicPassportPayloadSchema }),
);

type PublicLinkContent = typeof PublicLinkContentSchema.Type;

type ReplyPageItem = ConnectViewReplyPage["items"][number];

const REPLY_QUOTE_PREFIX = "reply:";

const HIDDEN_QUOTE = { visible: false } as const;

const quotedReplyId = (key: string) =>
  pipe(
    Option.liftPredicate(key, (candidate) => candidate.startsWith(REPLY_QUOTE_PREFIX)),
    Option.map((candidate) => candidate.slice(REPLY_QUOTE_PREFIX.length)),
  );

const quotedReplyIds = (resources: ConnectViewResources) =>
  Array.filterMap(Record.keys(resources.quotes), quotedReplyId);

const hideDeletedQuotes = (resources: ConnectViewResources, live: HashSet.HashSet<string>) => ({
  ...resources,
  quotes: Record.map(resources.quotes, (quote, key) =>
    Option.exists(quotedReplyId(key), (id) => !HashSet.has(live, id)) ? HIDDEN_QUOTE : quote,
  ),
});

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
  readonly link: Pick<LiveLink, "token" | "organizationId">;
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
        Effect.map(loadLiveEventIds(Array.map(payload.turns, ({ id }) => id)), (live) => ({
          kind,
          payload: {
            ...payload,
            turns: Array.filter(payload.turns, ({ id }) => HashSet.has(live, id)),
          },
        })),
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
      Option.fromNullable(link.post),
      Option.map(({ team }) => ({ name: team.name, emoji: team.emoji })),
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

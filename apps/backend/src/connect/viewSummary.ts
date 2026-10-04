import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewAuthor, ConnectViewDecision } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "./viewContext";
import { ACTOR_IDENTITY_SELECT, type ActorIdentityRow } from "@reintersect/database";
import { connectConversationUrl } from "@reintersect/effect/schema";
import {
  ActorAvatar,
  type ActorIdentity,
  actorIdentity,
  connectAvatarPath,
  deriveAvatarKey,
  shareUrl,
} from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { DateTime, Effect, Option, pipe } from "effect";
import { VIEW_REACTIONS_ARGS, viewReactionsArgs, wholeItemReactions } from "./viewReactions";
import { VIEW_REPLICA_SELECT } from "./viewSlack";
import { createdWithin } from "./viewVisibility";

export const VIEW_POST_SELECT = {
  id: true,
  title: true,
  aiGeneratedTitle: true,
  createdAt: true,
  editedAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  currentDecision: {
    select: { id: true, titleText: true, summaryText: true, createdAt: true, crossable: true },
  },
  reactions: VIEW_REACTIONS_ARGS,
  connectReplica: { select: VIEW_REPLICA_SELECT },
} satisfies Prisma.TeamMessageBoardPostSelect;

export const viewPostSelect = (until: Option.Option<Date>) =>
  ({
    ...VIEW_POST_SELECT,
    reactions: viewReactionsArgs(until),
  }) satisfies Prisma.TeamMessageBoardPostSelect;

type ViewPostRow = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof VIEW_POST_SELECT }>;

interface ViewAvatarUrlOptions {
  readonly identity: ActorIdentity;
  readonly linkNonce: string;
}

const viewAvatarUrl = ({ identity, linkNonce }: ViewAvatarUrlOptions) =>
  pipe(
    identity.avatar,
    Option.map(
      ActorAvatar.$match({
        StorageKey: () =>
          connectAvatarPath({
            actorId: identity.id,
            key: deriveAvatarKey({ nonce: linkNonce, actorId: identity.id }),
          }),
        Url: ({ url }) => url,
        Toolkit: ({ slug }) => `/toolkit-logo/${encodeURIComponent(slug)}?v=2`,
      }),
    ),
    Option.getOrNull,
  );

interface ToViewAuthorOptions {
  readonly author: ActorIdentityRow;
  readonly context: ViewContext;
}

export const toViewAuthor = ({ author, context }: ToViewAuthorOptions) => {
  const identity = actorIdentity(author);

  return {
    id: identity.id,
    name: identity.name,
    avatarUrl: viewAvatarUrl({ identity, linkNonce: context.linkNonce }),
    kind: identity.kind,
    ...Option.match(identity.external, {
      onNone: () => ({
        workspaceName: identity.kind === "member" ? context.circle.org.name : null,
        peerKind: null,
      }),
      onSome: ({ workspaceName, peerKind }) => ({ workspaceName, peerKind }),
    }),
  } satisfies ConnectViewAuthor;
};

interface ToViewDecisionOptions {
  readonly post: ViewPostRow;
  readonly context: ViewContext;
}

const toViewDecision = ({ post, context }: ToViewDecisionOptions) =>
  pipe(
    Option.fromNullable(post.currentDecision),
    Option.filter(
      ({ crossable, createdAt }) =>
        crossable && createdWithin({ until: context.visibility.until, createdAt }),
    ),
    Option.map(
      (decision): ConnectViewDecision => ({
        id: decision.id,
        title: decision.titleText,
        summary: decision.summaryText,
        resolvedAt: DateTime.unsafeMake(decision.createdAt),
        url: `${connectConversationUrl({
          shareUrl,
          connectionId: context.connectionId,
          key: context.key,
          postId: post.id,
        })}#decision`,
      }),
    ),
    Option.getOrNull,
  );

export const optionalDateTime = (date: Date | null) =>
  pipe(Option.fromNullable(date), Option.map(DateTime.unsafeMake), Option.getOrNull);

interface ViewTitleSource {
  readonly title: JSONContent;
  readonly aiGeneratedTitle: string | null;
}

export const viewTitle = ({ title, aiGeneratedTitle }: ViewTitleSource) =>
  convertToPlainText("title", title).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed(aiGeneratedTitle ?? "")),
  );

interface ToViewConversationBaseOptions {
  readonly post: ViewPostRow;
  readonly context: ViewContext;
  readonly lastActivityAt: Date;
  readonly replyCount: number;
}

export const toViewConversationBase = Effect.fn("connect.view.conversationBase")(function* ({
  post,
  context,
  lastActivityAt,
  replyCount,
}: ToViewConversationBaseOptions) {
  const title = yield* viewTitle(post);

  return {
    id: post.id,
    title,
    author: toViewAuthor({ author: post.author, context }),
    createdAt: DateTime.unsafeMake(post.createdAt),
    editedAt: optionalDateTime(post.editedAt),
    lastActivityAt: DateTime.unsafeMake(lastActivityAt),
    replyCount,
    decision: toViewDecision({ post, context }),
    reactions: wholeItemReactions(post.reactions),
  };
});

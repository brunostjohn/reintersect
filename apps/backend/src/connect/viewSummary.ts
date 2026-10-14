import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewAuthor, ConnectViewDecision } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "./viewContext";
import { ACTOR_IDENTITY_SELECT, type ActorIdentityRow } from "@reintersect/database";
import { actorIdentity } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { DateTime, Effect, Option, pipe, String } from "effect";
import { VIEW_REPLICA_SELECT } from "./viewChat";
import { VIEW_REACTIONS_ARGS, viewReactionsArgs, wholeItemReactions } from "./viewReactions";
import { decisionVisible } from "./viewVisibility";

export const VIEW_POST_SELECT = {
  id: true,
  title: true,
  aiGeneratedTitle: true,
  createdAt: true,
  editedAt: true,
  fromChat: true,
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

interface ToViewAuthorOptions {
  readonly author: ActorIdentityRow;
  readonly context: ViewContext;
}

export const toViewAuthor = ({ author, context }: ToViewAuthorOptions) => {
  const identity = actorIdentity(author);

  return {
    id: identity.id,
    name: identity.name,
    avatarUrl: context.links.avatarUrl(identity),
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
    Option.filter((decision) => decisionVisible({ visibility: context.visibility, decision })),
    Option.map(
      (decision): ConnectViewDecision => ({
        id: decision.id,
        title: decision.titleText,
        summary: decision.summaryText,
        resolvedAt: DateTime.unsafeMake(decision.createdAt),
        url: `${context.links.conversationUrl(post.id)}#decision`,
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
    Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
    Effect.map((written) =>
      String.isNonEmpty(String.trim(written)) ? written : (aiGeneratedTitle ?? ""),
    ),
  );

export interface ViewConversationStarter {
  readonly author: ActorIdentityRow;
  readonly createdAt: Date;
}

interface ToViewConversationBaseOptions {
  readonly post: ViewPostRow;
  readonly context: ViewContext;
  readonly lastActivityAt: Date;
  readonly replyCount: number;
  readonly starter?: Option.Option<ViewConversationStarter>;
}

export const toViewConversationBase = Effect.fn("connect.view.conversationBase")(function* ({
  post,
  context,
  lastActivityAt,
  replyCount,
  starter = Option.none(),
}: ToViewConversationBaseOptions) {
  const title = yield* viewTitle(post);

  const opened = Option.getOrElse(
    Option.filter(starter, () => post.fromChat),
    (): ViewConversationStarter => ({ author: post.author, createdAt: post.createdAt }),
  );

  return {
    id: post.id,
    title,
    author: toViewAuthor({ author: opened.author, context }),
    createdAt: DateTime.unsafeMake(opened.createdAt),
    editedAt: optionalDateTime(post.editedAt),
    lastActivityAt: DateTime.unsafeMake(lastActivityAt),
    replyCount,
    decision: toViewDecision({ post, context }),
    reactions: wholeItemReactions(post.reactions),
    fromChat: post.fromChat,
  };
});

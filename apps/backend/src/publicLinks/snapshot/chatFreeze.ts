import type { ActorIdentityRow } from "@reintersect/database";
import type { ConnectViewResources } from "@reintersect/effect/schema";
import type {
  PublicChatAgentCard,
  PublicChatMessage,
  PublicChatOpening,
} from "@reintersect/effect/types";
import type { ViewerCallTarget, ViewerDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ViewContext } from "#connect/viewContext";
import type { PublicMessageRow } from "./chatRows";
import { connectViewMentionKey } from "@reintersect/effect/schema";
import { referencedMessageIds, sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { Array, DateTime, Effect, HashMap, HashSet, Option, pipe, Record } from "effect";
import { loadViewCustomEmoji } from "#connect/viewCustomEmoji";
import { loadViewLinkPreviews } from "#connect/viewLinks";
import { loadViewMentions } from "#connect/viewMentions";
import { loadViewMessageRefs } from "#connect/viewMessageRefs";
import { collectViewNodes } from "#connect/viewNodes";
import { loadViewPublicTargets } from "#connect/viewPublicTargets";
import {
  reactionCustomEmojiIds,
  textReactionGroups,
  wholeItemReactions,
} from "#connect/viewReactions";
import { loadViewRecords } from "#connect/viewRecords";
import { viewReferences } from "#connect/viewReferences";
import { optionalDateTime, toViewAuthor } from "#connect/viewSummary";
import { loadViewReferenceWhy } from "#connect/viewWhy";
import {
  agentBlocks,
  bodyExcerpt,
  isGifBody,
  publicChatBody,
  REPLY_SNIPPET_MAX_LENGTH,
  uploadIds,
} from "./chatBody";
import {
  chatLinkMedia,
  loadChatFileResources,
  messageFiles,
  type OwnedFile,
  videoFileIds,
} from "./chatFiles";
import { chatQuoteResources } from "./chatQuotes";
import { withoutVideoPlayback } from "./viewMedia";

type ViewMention = ConnectViewResources["mentions"][string];

type ViewDecisionResource = ConnectViewResources["decisions"][string];

export interface FrozenOpening {
  readonly postId: string;
  readonly title: string;
  readonly author: ActorIdentityRow;
  readonly createdAt: Date;
  readonly content: JSONContent;
  readonly files: ReadonlyArray<OwnedFile>;
}

export interface FrozenDecision {
  readonly id: string;
  readonly postId: string;
  readonly title: string;
  readonly document: JSONContent;
  readonly decidedAt: Date;
  readonly owners: ReadonlyArray<ActorIdentityRow>;
}

export interface FreezeChatOptions {
  readonly context: ViewContext;
  readonly rows: ReadonlyArray<PublicMessageRow>;
  readonly quoted: ReadonlyArray<PublicMessageRow>;
  readonly opening: Option.Option<FrozenOpening>;
  readonly decision: Option.Option<FrozenDecision>;
  readonly runs: HashMap.HashMap<string, PublicChatAgentCard>;
  readonly postId: Option.Option<string>;
}

const NO_CARD_DETAIL = { title: null, state: null } as const;

const messageCards = (row: PublicMessageRow, runs: FreezeChatOptions["runs"]) =>
  Array.map(
    agentBlocks(row.content),
    ({ kind, id }): PublicChatAgentCard =>
      Option.getOrElse(
        Option.filter(HashMap.get(runs, id), () => kind === "run"),
        () => ({ kind, ...NO_CARD_DETAIL }),
      ),
  );

export const freezeChat = Effect.fn("publicLinks.snapshot.freezeChat")(function* ({
  context,
  rows,
  quoted,
  opening,
  decision,
  runs,
  postId,
}: FreezeChatOptions) {
  const pageIds = HashSet.fromIterable(Array.map(rows, ({ id }) => id));
  const owned = [
    ...Option.match(opening, { onNone: () => [], onSome: ({ files }) => files }),
    ...Array.flatMap(rows, messageFiles),
  ];
  const videoIds = HashSet.fromIterable(videoFileIds(owned));
  const sources = [
    ...Array.map([...rows, ...quoted], ({ content }) => content),
    ...Option.toArray(Option.map(opening, ({ content }) => content)),
    ...Option.toArray(Option.map(decision, ({ document }) => document)),
  ];
  const [messageRefs, publicLinks] = yield* Effect.all(
    [
      loadViewMessageRefs({
        context,
        messageIds: Array.filter(referencedMessageIds(sources), (id) => HashSet.has(pageIds, id)),
      }),
      loadViewPublicTargets({ orgId: context.circle.orgId, documents: sources }),
    ],
    { concurrency: 2 },
  );
  const scope = {
    teamId: context.circle.id,
    sharedIds: HashSet.fromIterable([
      ...pageIds,
      ...Array.map(quoted, ({ id }) => id),
      ...Option.toArray(Option.map(opening, ({ postId: openingPostId }) => openingPostId)),
      ...videoIds,
    ]),
    calls: HashMap.empty<string, ViewerCallTarget>(),
    decisions: HashMap.fromIterable(
      Option.toArray(
        Option.map(
          decision,
          ({ id, postId: decidedPostId, title }) =>
            [
              id,
              { title, url: `${context.links.conversationUrl(decidedPostId)}#decision` },
            ] as const,
        ),
      ),
    ),
    conversationUrl: context.links.conversationUrl,
    messages: messageRefs,
    publicLinks,
  } satisfies ViewerDocumentScope;

  const bodyOf = (content: JSONContent) =>
    publicChatBody(sanitizeViewerDocument(scope, content), { videoIds });
  const bodies = HashMap.fromIterable(
    Array.map([...rows, ...quoted], (row) => [row.id, bodyOf(row.content)] as const),
  );
  const openingBody = Option.map(opening, ({ content }) => bodyOf(content));
  const decisionBody = Option.map(decision, ({ document }) => bodyOf(document));
  const bodyFor = (id: string) =>
    Option.getOrElse(HashMap.get(bodies, id), (): JSONContent => ({ type: "doc", content: [] }));

  const items = [
    ...Option.toArray(
      Option.zipWith(opening, openingBody, ({ postId: id }, content) => ({ id, content })),
    ),
    ...Array.map(rows, ({ id }) => ({ id, content: bodyFor(id) })),
  ];
  const documents = [
    ...Array.map(items, ({ content }) => content),
    ...Option.toArray(decisionBody),
  ];
  const nodes = collectViewNodes(documents);
  const reactions = Array.flatMap(rows, (row) => row.reactions);

  const [fileResources, customEmoji, mentions, previews, records, referenceWhy] = yield* Effect.all(
    [
      loadChatFileResources({
        context,
        owned,
        documents: [
          ...Array.map(rows, ({ content }) => content),
          ...Option.toArray(Option.map(opening, ({ content }) => content)),
        ],
        postId,
      }),
      loadViewCustomEmoji({
        orgId: context.circle.orgId,
        emojiIds: [...nodes.customEmojiIds, ...reactionCustomEmojiIds(reactions)],
      }),
      loadViewMentions({
        context,
        mentions: Array.filter(nodes.mentions, ({ itemType }) => itemType !== "post"),
      }),
      loadViewLinkPreviews({ context, items }),
      loadViewRecords({ orgId: context.circle.orgId, references: nodes.references }),
      loadViewReferenceWhy({ context, items }),
    ],
    { concurrency: 6 },
  );

  const authorOf = (author: ActorIdentityRow) => toViewAuthor({ author, context });
  const openingMention = Option.map(
    opening,
    ({ postId: id, title, author, createdAt }) =>
      [
        connectViewMentionKey({ itemType: "post", id }),
        {
          kind: "post",
          title,
          viewerPath: "",
          author: authorOf(author),
          replyCount: rows.length,
          createdAt: DateTime.unsafeMake(createdAt),
        } satisfies ViewMention,
      ] as const,
  );

  const resources = withoutVideoPlayback({
    ...fileResources,
    customEmoji,
    mentions: { ...mentions, ...Record.fromEntries(Option.toArray(openingMention)) },
    quotes: chatQuoteResources({
      sources: nodes.quotes,
      rows: [...rows, ...quoted],
      owned,
      opening: Option.zipWith(opening, openingBody, ({ postId: id, author, createdAt }, body) => ({
        postId: id,
        author,
        createdAt,
        body,
      })),
      pageIds,
      bodyFor,
      authorOf,
    }),
    references: viewReferences({ references: nodes.references, previews, records }),
    referenceWhy,
    decisions: Record.fromEntries(
      Option.toArray(
        Option.zipWith(
          decision,
          decisionBody,
          ({ id, title, decidedAt, owners }, document) =>
            [
              id,
              {
                document,
                title,
                status: "current",
                decidedAt: DateTime.unsafeMake(decidedAt),
                owners: Array.map(owners, authorOf),
              } satisfies ViewDecisionResource,
            ] as const,
        ),
      ),
    ),
    textReactions: Record.fromEntries(
      Array.filterMap(rows, ({ id, reactions: own }) =>
        Option.map(
          Option.liftPredicate(textReactionGroups(own), Array.isNonEmptyReadonlyArray),
          (groups) => [id, groups] as const,
        ),
      ),
    ),
    slack: {},
    chat: {},
    screenStudio: {},
    calls: {},
    integrationBlocks: {},
  } satisfies ConnectViewResources);

  const replyTarget = (row: PublicMessageRow) =>
    pipe(
      Option.fromNullable(row.replyToMessage ?? row.repliesTo),
      Option.map((target): NonNullable<PublicChatMessage["replyTo"]> => {
        if (target.internal) return { _tag: "unavailable" };

        const onPage = HashSet.has(pageIds, target.id);

        return {
          _tag: "message",
          messageId: target.id,
          author: authorOf(target.author),
          snippet: onPage ? bodyExcerpt(bodyOf(target.content), REPLY_SNIPPET_MAX_LENGTH) : "",
          attachmentCount: onPage ? uploadIds(target.content).length : 0,
          onPage,
        };
      }),
      Option.getOrNull,
    );

  const messages = Array.map(
    rows,
    (row): PublicChatMessage => ({
      id: row.id,
      author: authorOf(row.author),
      createdAt: DateTime.unsafeMake(row.saidAt ?? row.createdAt),
      editedAt: optionalDateTime(row.editedAt),
      content: bodyFor(row.id),
      fileIds: Array.map(messageFiles(row), ({ file }) => file.id),
      gif: isGifBody(row.content),
      replyTo: replyTarget(row),
      reactions: wholeItemReactions(row.reactions),
      cards: messageCards(row, runs),
    }),
  );

  return {
    messages,
    opening: Option.zipWith(
      opening,
      openingBody,
      ({ author, createdAt, files }, content): PublicChatOpening => ({
        author: authorOf(author),
        createdAt: DateTime.unsafeMake(createdAt),
        content,
        fileIds: Array.map(files, ({ file }) => file.id),
      }),
    ),
    resources,
    media: chatLinkMedia(resources, owned),
    bodyFor,
  };
});

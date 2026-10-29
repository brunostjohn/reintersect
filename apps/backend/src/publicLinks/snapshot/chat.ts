import type { TranscriptItemPreview } from "@reintersect/database/agentTranscript";
import type { Prisma, PublicLink } from "@reintersect/database/generatedClient";
import type { ConnectViewAuthor, ConnectViewResources } from "@reintersect/effect/schema";
import type { PublicChatPart, PublicChatTurn } from "@reintersect/effect/types";
import type { SharedCallTarget, SharedDocumentScope } from "@reintersect/tiptap/server";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import {
  readToolkitMetadata,
  readToolMetadata,
  resolveActorAvatarUrl,
} from "@reintersect/effect/services";
import { PublicChatPayloadSchema } from "@reintersect/effect/types";
import { ActorAvatar, actorIdentity } from "@reintersect/effect/utils";
import { documentNode } from "@reintersect/tiptap/isomorphic";
import { sanitizeSharedPrompt } from "@reintersect/tiptap/server";
import {
  Array,
  DateTime,
  Effect,
  HashMap,
  HashSet,
  Match,
  Option,
  Order,
  pipe,
  Record,
  Schema,
} from "effect";
import { collectViewNodes } from "#connect/viewNodes";
import { loadViewPublicTargets } from "#connect/viewPublicTargets";
import { loadViewRecords } from "#connect/viewRecords";
import { viewReferences } from "#connect/viewReferences";
import { DbError } from "#errors/index";
import {
  loadChatCustomEmoji,
  loadChatFiles,
  loadChatMentions,
  markdownEmojiNames,
  markdownFileIds,
  markdownMentions,
} from "./chatMedia";
import { connectorToolSlugs, mergeChatParts, publicChatSteps } from "./chatSteps";
import { publicLinkMedia } from "./viewMedia";

const EMPTY_SCOPE = {
  teamId: null,
  sharedIds: HashSet.empty<string>(),
  calls: HashMap.empty<string, SharedCallTarget>(),
} satisfies SharedDocumentScope;

const TextPart = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const ABSOLUTE_URL = /^https?:\/\//iu;

const CHAT_MEMBER_SELECT = {
  id: true,
  userId: true,
  user: { select: { firstName: true, lastName: true, name: true, image: true } },
} satisfies Prisma.MemberSelect;

const chatSelect = (eventIds: Option.Option<ReadonlyArray<string>>) =>
  ({
    id: true,
    title: true,
    conversationType: true,
    organization: { select: { name: true } },
    member: { select: CHAT_MEMBER_SELECT },
    tasks: { where: { kind: "Subagent" }, select: { toolCallId: true, description: true } },
    events: {
      where: {
        parentId: null,
        ...Option.match(eventIds, {
          onNone: () => ({}),
          onSome: (ids) => ({ id: { in: [...ids] } }),
        }),
      },
      orderBy: { sortPath: "asc" },
      select: {
        id: true,
        userMessage: {
          select: {
            createdAt: true,
            content: true,
            author: { select: CHAT_MEMBER_SELECT },
            attachments: { orderBy: { position: "asc" }, select: { fileUploadId: true } },
          },
        },
        assistantMessage: {
          select: {
            createdAt: true,
            completedAt: true,
            segments: { where: { kind: "text" }, select: { anchor: true, part: true } },
            items: { where: { hidden: false }, select: { partIndex: true, preview: true } },
          },
        },
      },
    },
  }) satisfies Prisma.MemberAgentConversationSelect;

export type ChatRow = Prisma.MemberAgentConversationGetPayload<{
  select: ReturnType<typeof chatSelect>;
}>;

type ChatEvent = ChatRow["events"][number];

type ChatMember = ChatRow["member"];

type AssistantRow = NonNullable<ChatEvent["assistantMessage"]>;

const agentHarness = Match.type<ChatRow["conversationType"]>().pipe(
  Match.when("reintersect", () => null),
  Match.when("claudeCode", () => "claudeCode" as const),
  Match.when("codex", () => "codex" as const),
  Match.exhaustive,
);

const agentName = Match.type<ChatRow["conversationType"]>().pipe(
  Match.when("reintersect", () => m.common_labels_reintersect()),
  Match.when("claudeCode", () => "Claude Code"),
  Match.when("codex", () => "Codex"),
  Match.exhaustive,
);

const chatEntry = ({ id, userMessage, assistantMessage }: ChatEvent) =>
  Option.orElse(
    Option.map(Option.fromNullable(userMessage), (message) => ({
      _tag: "user" as const,
      id,
      message,
    })),
    () =>
      pipe(
        Option.fromNullable(assistantMessage),
        Option.filter(({ completedAt }) => completedAt !== null),
        Option.map((message) => ({ _tag: "assistant" as const, id, message })),
      ),
  );

export type ChatEntry = Option.Option.Value<ReturnType<typeof chatEntry>>;

export const chatEntries = (events: ReadonlyArray<ChatEvent>) => Array.filterMap(events, chatEntry);

const answeredEntries = (events: ReadonlyArray<ChatEvent>) => {
  const entries = chatEntries(events);

  return Option.match(
    Array.findLastIndex(entries, ({ _tag }) => _tag === "assistant"),
    {
      onNone: () => [],
      onSome: (last) => Array.take(entries, last + 1),
    },
  );
};

const markdownOf = (part: unknown) =>
  Option.map(Schema.decodeUnknownOption(TextPart)(part), ({ text }) => text);

const toolkitEntry = (toolSlug: string) =>
  readToolMetadata(toolSlug).pipe(
    Effect.flatMap(({ toolkitSlug }) => readToolkitMetadata(toolkitSlug)),
    Effect.map(({ name }) => Option.some([toolSlug, name] as const)),
    Effect.catchTags({
      ComposioError: () => Effect.succeedNone,
      NotFoundError: () => Effect.succeedNone,
    }),
  );

const loadToolkitNames = Effect.fn("publicLinks.snapshot.chatToolkitNames")(function* (
  previews: ReadonlyArray<TranscriptItemPreview>,
) {
  const entries = yield* Effect.forEach(
    Array.dedupe(Array.flatMap(previews, connectorToolSlugs)),
    toolkitEntry,
    { concurrency: 4 },
  );

  return HashMap.fromIterable(Array.getSomes(entries));
});

interface ChatAuthorOptions {
  readonly member: ChatMember;
  readonly workspaceName: string;
}

const toChatAuthor = Effect.fn("publicLinks.snapshot.chatAuthor")(function* ({
  member,
  workspaceName,
}: ChatAuthorOptions) {
  const identity = actorIdentity({ id: member.id, kind: "member", member });
  const avatar = Option.map(identity.avatar, (source) =>
    source._tag === "StorageKey" && ABSOLUTE_URL.test(source.key)
      ? ActorAvatar.Url({ url: source.key })
      : source,
  );
  const avatarUrl = yield* resolveActorAvatarUrl({ avatar, cdn: "apollo" }).pipe(
    Effect.catchTag("S3Error", () => Effect.succeedNone),
  );

  return {
    id: identity.id,
    name: identity.name,
    avatarUrl: Option.getOrNull(avatarUrl),
    kind: "member",
    workspaceName,
    peerKind: null,
  } satisfies ConnectViewAuthor;
});

interface IndexedParts {
  readonly index: number;
  readonly parts: ReadonlyArray<PublicChatPart>;
}

interface AssistantPartsOptions {
  readonly message: AssistantRow;
  readonly toolkitNames: HashMap.HashMap<string, string>;
  readonly taskDescriptions: HashMap.HashMap<string, string>;
}

const assistantParts = ({ message, toolkitNames, taskDescriptions }: AssistantPartsOptions) =>
  mergeChatParts(
    pipe(
      Array.filterMap(message.segments, ({ anchor, part }) =>
        Option.map(
          markdownOf(part),
          (markdown): IndexedParts => ({ index: anchor, parts: [{ _tag: "text", markdown }] }),
        ),
      ),
      Array.appendAll(
        Array.map(
          message.items,
          ({ partIndex, preview }): IndexedParts => ({
            index: partIndex,
            parts: publicChatSteps({ preview, toolkitNames, taskDescriptions }),
          }),
        ),
      ),
      Array.sort(Order.mapInput(Order.number, ({ index }: IndexedParts) => index)),
      Array.flatMap(({ parts }) => parts),
    ),
  );

export interface LoadChatRowOptions {
  readonly conversationId: string;
  readonly organizationId: string;
  readonly eventIds: Option.Option<ReadonlyArray<string>>;
}

export const loadChatRow = Effect.fn("publicLinks.snapshot.chatRow")(function* ({
  conversationId,
  organizationId,
  eventIds,
}: LoadChatRowOptions) {
  const db = yield* PrismaService;

  const row = yield* db.memberAgentConversation
    .findFirst({
      where: { id: conversationId, organizationId, deletedAt: null },
      select: chatSelect(eventIds),
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared chat" })));

  return Option.fromNullable(row);
});

export interface FreezeChatTurnsOptions {
  readonly conversation: ChatRow;
  readonly entries: ReadonlyArray<ChatEntry>;
  readonly orgId: string;
  readonly token: string;
}

export const freezeChatTurns = Effect.fn("publicLinks.snapshot.chatTurns")(function* ({
  conversation,
  entries,
  orgId,
  token,
}: FreezeChatTurnsOptions) {
  const conversationId = conversation.id;
  const workspaceName = conversation.organization.name;
  const markdown = Array.flatMap(entries, (entry) =>
    entry._tag === "assistant"
      ? Array.filterMap(entry.message.segments, ({ part }) => markdownOf(part))
      : [],
  );
  const attachmentIds = Array.flatMap(entries, (entry) =>
    entry._tag === "user"
      ? Array.map(entry.message.attachments, ({ fileUploadId }) => fileUploadId)
      : [],
  );
  const previews = Array.flatMap(entries, (entry) =>
    entry._tag === "assistant" ? Array.map(entry.message.items, ({ preview }) => preview) : [],
  );
  const promptSources = Array.flatMap(entries, (entry) =>
    entry._tag === "user" ? [[entry.id, entry.message.content] as const] : [],
  );
  const publicLinks = yield* loadViewPublicTargets({
    orgId,
    documents: Array.map(promptSources, ([, content]) => content),
  });
  const prompts = HashMap.fromIterable(
    Array.map(
      promptSources,
      ([id, content]) =>
        [id, sanitizeSharedPrompt({ ...EMPTY_SCOPE, publicLinks }, content)] as const,
    ),
  );
  const promptReferences = collectViewNodes([...HashMap.values(prompts)]).references;
  const taskDescriptions = HashMap.fromIterable(
    Array.filterMap(conversation.tasks, ({ toolCallId, description }) =>
      Option.map(Option.fromNullable(toolCallId), (id) => [id, description] as const),
    ),
  );

  const [chatFiles, mentions, customEmoji, toolkitNames, owner, records] = yield* Effect.all(
    [
      loadChatFiles({
        conversationId,
        token,
        fileIds: [...attachmentIds, ...Array.flatMap(markdown, markdownFileIds)],
      }),
      loadChatMentions({ orgId, mentions: Array.flatMap(markdown, markdownMentions) }),
      loadChatCustomEmoji({ orgId, names: Array.flatMap(markdown, markdownEmojiNames) }),
      loadToolkitNames(previews),
      toChatAuthor({ member: conversation.member, workspaceName }),
      loadViewRecords({ orgId, references: promptReferences }),
    ],
    { concurrency: 6 },
  );

  const turns = yield* Effect.forEach(entries, (entry) =>
    Match.value(entry).pipe(
      Match.tag("user", ({ id, message }) =>
        Effect.map(
          toChatAuthor({ member: message.author, workspaceName }),
          (author): PublicChatTurn => ({
            _tag: "user",
            id,
            createdAt: DateTime.unsafeMake(message.createdAt),
            author,
            content: Option.getOrElse(HashMap.get(prompts, id), () => documentNode()),
            fileIds: Array.filterMap(message.attachments, ({ fileUploadId }) =>
              Option.liftPredicate(fileUploadId, (fileId) => Record.has(chatFiles.files, fileId)),
            ),
          }),
        ),
      ),
      Match.tag("assistant", ({ id, message }) =>
        Effect.succeed<PublicChatTurn>({
          _tag: "assistant",
          id,
          createdAt: DateTime.unsafeMake(message.createdAt),
          parts: assistantParts({ message, toolkitNames, taskDescriptions }),
        }),
      ),
      Match.exhaustive,
    ),
  );

  const resources = {
    ...chatFiles,
    customEmoji,
    mentions,
    quotes: {},
    references: viewReferences({
      references: promptReferences,
      previews: HashMap.empty(),
      records,
    }),
    referenceWhy: {},
    decisions: {},
    textReactions: {},
    slack: {},
    chat: {},
    screenStudio: {},
    calls: {},
    integrationBlocks: {},
  } satisfies ConnectViewResources;

  return {
    agent: {
      name: agentName(conversation.conversationType),
      seed: conversation.id,
      harness: agentHarness(conversation.conversationType),
    },
    owner,
    turns,
    resources,
  };
});

export interface BuildChatSnapshotOptions {
  readonly link: Pick<PublicLink, "agentConversationId" | "organizationId">;
  readonly token: string;
}

export const buildChatSnapshot = Effect.fn("publicLinks.snapshot.chat")(function* ({
  link,
  token,
}: BuildChatSnapshotOptions) {
  const conversationId = yield* Option.fromNullable(link.agentConversationId).pipe(
    Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
  );

  yield* Effect.annotateCurrentSpan({ "agentConversation.id": conversationId });

  const conversation = yield* loadChatRow({
    conversationId,
    organizationId: link.organizationId,
    eventIds: Option.none(),
  }).pipe(
    Effect.flatMap(
      Option.match({ onNone: () => new PublicLinkUnavailableError(), onSome: Effect.succeed }),
    ),
  );
  const frozen = yield* freezeChatTurns({
    conversation,
    entries: answeredEntries(conversation.events),
    orgId: link.organizationId,
    token,
  });
  const payload = yield* Schema.encode(PublicChatPayloadSchema)(frozen).pipe(Effect.orDie);

  return { payload, media: publicLinkMedia([frozen.resources]) };
});

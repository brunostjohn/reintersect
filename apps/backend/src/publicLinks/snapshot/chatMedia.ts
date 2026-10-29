import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewResources } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { attachmentWidths } from "@reintersect/effect/imageVariants";
import { CUSTOM_EMOJI_SHORTCODE_PATTERN, connectViewMentionKey } from "@reintersect/effect/schema";
import { publicLinkFilePath } from "@reintersect/effect/schema/permalinkUrls";
import { userDisplayName, viewAssetVariantPath } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Match, Option, pipe, Record, Schema, String } from "effect";
import { loadViewCustomEmoji } from "#connect/viewCustomEmoji";
import { DbError } from "#errors/index";

type ChatFileResource = ConnectViewResources["files"][string];

type ChatImageVariant = NonNullable<ChatFileResource["variants"]>[number];

type ChatVideoResource = ConnectViewResources["videos"][string];

type ChatMentionResource = ConnectViewResources["mentions"][string];

const MARKDOWN_FILE_ID =
  /<(?:(?:Image|Video)\b[^>]*?\bassetId|FileDownload\b[^>]*?\battachmentId)="([^"]+)"/gu;

const MARKDOWN_MENTION = /<Mention\b([^>]*)>/gu;

const MENTION_TYPE = /\btype="([^"]*)"/u;

const MENTION_ID = /\bid="([^"]*)"/u;

const EMOJI_SHORTCODE = new RegExp(CUSTOM_EMOJI_SHORTCODE_PATTERN.source, "gu");

const MentionType = Schema.Literal("person", "circle", "conversation");

export const CHAT_FILE_SELECT = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  width: true,
  height: true,
  imageAnimated: true,
  transformStatus: true,
  videoAsset: { select: { status: true, aspectRatio: true, durationMs: true } },
} satisfies Prisma.FileUploadSelect;

export type ChatFileRow = Prisma.FileUploadGetPayload<{ select: typeof CHAT_FILE_SELECT }>;

export interface MarkdownMention {
  readonly type: typeof MentionType.Type;
  readonly id: string;
}

const captures = (text: string, pattern: RegExp) =>
  Array.filterMap(Array.fromIterable(text.matchAll(pattern)), ([, value]) =>
    Option.fromNullable(value),
  );

const capture = (text: string, pattern: RegExp) => Option.fromNullable(pattern.exec(text)?.[1]);

export const markdownFileIds = (markdown: string) => captures(markdown, MARKDOWN_FILE_ID);

export const markdownEmojiNames = (markdown: string) => captures(markdown, EMOJI_SHORTCODE);

export const markdownMentionKey = ({ type, id }: MarkdownMention) =>
  connectViewMentionKey({ itemType: type === "conversation" ? "post" : type, id });

export const markdownMentions = (markdown: string) =>
  Array.filterMap(
    captures(markdown, MARKDOWN_MENTION),
    (attributes): Option.Option<MarkdownMention> =>
      Option.all({
        type: Option.flatMap(
          capture(attributes, MENTION_TYPE),
          Schema.decodeUnknownOption(MentionType),
        ),
        id: capture(attributes, MENTION_ID),
      }),
  );

const fileKind = (mimeType: string) =>
  Match.value(mimeType).pipe(
    Match.when(String.startsWith("image/"), () => "image" as const),
    Match.when(String.startsWith("video/"), () => "video" as const),
    Match.orElse(() => "file" as const),
  );

const posterPath = (base: string, file: ChatFileRow) =>
  pipe(
    Array.last(attachmentWidths(file.width ?? undefined)),
    Option.filter(() => file.transformStatus === "Completed"),
    Option.map((width) => viewAssetVariantPath({ base, width, format: "webp" })),
  );

const imageFormats = (file: ChatFileRow): ReadonlyArray<ChatImageVariant["format"]> =>
  file.imageAnimated === true ? ["webp"] : ["avif", "webp"];

const imageVariants = (base: string, file: ChatFileRow) =>
  Array.flatMap(attachmentWidths(file.width ?? undefined), (width) =>
    Array.map(
      imageFormats(file),
      (format): ChatImageVariant => ({
        width,
        format,
        url: viewAssetVariantPath({ base, width, format }),
      }),
    ),
  );

const chatFileResource = (base: string, file: ChatFileRow) => {
  const shared = {
    name: file.fileName,
    mimeType: file.mimeType,
    size: file.fileSize,
    width: file.width ?? undefined,
    height: file.height ?? undefined,
    url: base,
  };

  return Match.value(fileKind(file.mimeType)).pipe(
    Match.when(
      "image",
      (kind): ChatFileResource => ({ ...shared, kind, variants: imageVariants(base, file) }),
    ),
    Match.when(
      "video",
      (kind): ChatFileResource => ({
        ...shared,
        kind,
        thumbnailUrl: Option.getOrUndefined(posterPath(base, file)),
      }),
    ),
    Match.when("file", (kind): ChatFileResource => ({ ...shared, kind })),
    Match.exhaustive,
  );
};

const chatVideoResource = (base: string, file: ChatFileRow) =>
  Option.map(
    Option.fromNullable(file.videoAsset),
    (asset): ChatVideoResource => ({
      status: asset.status,
      playbackId: null,
      tokens: null,
      expiresAt: null,
      posterUrl: Option.getOrNull(posterPath(base, file)),
      aspectRatio: asset.aspectRatio ?? undefined,
      durationMs: asset.durationMs ?? undefined,
      viewerPath: "",
    }),
  );

export interface PublicFileResourcesOptions {
  readonly token: string;
  readonly rows: ReadonlyArray<ChatFileRow>;
}

export const publicFileResources = ({ token, rows }: PublicFileResourcesOptions) => {
  const located = Array.map(rows, (file) => ({
    file,
    base: publicLinkFilePath({ token, fileId: file.id }),
  }));

  return {
    files: Record.fromEntries(
      Array.map(located, ({ file, base }) => [file.id, chatFileResource(base, file)] as const),
    ),
    videos: Record.fromEntries(
      Array.filterMap(located, ({ file, base }) =>
        Option.map(chatVideoResource(base, file), (video) => [file.id, video] as const),
      ),
    ),
  };
};

export interface LoadChatFilesOptions {
  readonly conversationId: string;
  readonly token: string;
  readonly fileIds: ReadonlyArray<string>;
}

export const loadChatFiles = Effect.fn("publicLinks.snapshot.chatFiles")(function* ({
  conversationId,
  token,
  fileIds,
}: LoadChatFilesOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.fileUpload
    .findMany({
      where: {
        id: { in: Array.dedupe(fileIds) },
        status: "Uploaded",
        OR: [
          { agentConversationId: conversationId },
          {
            agentConversationAttachment: {
              OR: [{ userMessage: { conversationId } }, { assistantMessage: { conversationId } }],
            },
          },
        ],
      },
      select: CHAT_FILE_SELECT,
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared chat files" })));

  return publicFileResources({ token, rows });
});

const hiddenMentionLabel = Match.type<MarkdownMention["type"]>().pipe(
  Match.when("person", () => m.public_links_steps_mention_person()),
  Match.when("circle", () => m.public_links_steps_mention_circle()),
  Match.when("conversation", () => m.public_links_steps_mention_conversation()),
  Match.exhaustive,
);

export interface LoadChatMentionsOptions {
  readonly orgId: string;
  readonly mentions: ReadonlyArray<MarkdownMention>;
}

export const loadChatMentions = Effect.fn("publicLinks.snapshot.chatMentions")(function* ({
  orgId,
  mentions,
}: LoadChatMentionsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(mentions)) return Record.empty<string, ChatMentionResource>();

  const personIds = Array.dedupe(
    Array.filterMap(mentions, ({ type, id }) => Option.liftPredicate(id, () => type === "person")),
  );

  const members = yield* db.member
    .findMany({
      where: { id: { in: personIds }, organizationId: orgId },
      select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to resolve the chat mentions" })));
  const names = HashMap.fromIterable(
    Array.map(members, ({ id, user }) => [id, userDisplayName(user)] as const),
  );

  return Record.fromEntries(
    Array.map(
      mentions,
      ({ type, id }) =>
        [
          markdownMentionKey({ type, id }),
          Option.match(
            Option.filter(HashMap.get(names, id), () => type === "person"),
            {
              onNone: (): ChatMentionResource => ({
                kind: "hidden",
                label: hiddenMentionLabel(type),
              }),
              onSome: (name): ChatMentionResource => ({ kind: "person", name, avatarUrl: null }),
            },
          ),
        ] as const,
    ),
  );
});

export interface LoadChatCustomEmojiOptions {
  readonly orgId: string;
  readonly names: ReadonlyArray<string>;
}

export const loadChatCustomEmoji = Effect.fn("publicLinks.snapshot.chatCustomEmoji")(function* ({
  orgId,
  names,
}: LoadChatCustomEmojiOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(names)) return {};

  const rows = yield* db.customEmoji
    .findMany({
      where: { organizationId: orgId, activeName: { in: Array.dedupe(names) } },
      select: { id: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the chat emoji" })));

  return yield* loadViewCustomEmoji({ orgId, emojiIds: Array.map(rows, ({ id }) => id) });
});

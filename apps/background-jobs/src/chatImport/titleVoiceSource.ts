import type { TitleVoiceInput } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe, String } from "effect";
import {
  TITLE_VOICE_MESSAGE_MAX_CHARS,
  TITLE_VOICE_REPLY_COUNT,
  TITLE_VOICE_REPLY_MAX_CHARS,
  TITLE_VOICE_SAMPLE_POOL,
} from "#chatImport/constants";
import { threadIdOf } from "#chatImport/threadId";
import { boundVoiceSample, clipText } from "#chatImport/titleVoice";

const AUTHOR_SELECT = { id: true, displayName: true, realName: true } as const;

const FOLDED_TITLE_VOICE_REPLY_COUNT = 6;

const REPLY_SELECT = { plainText: true, author: { select: AUTHOR_SELECT } } as const;

interface NamedPerson {
  readonly displayName: string;
  readonly realName: string;
}

const personName = ({ displayName, realName }: NamedPerson) => displayName || realName;

export const loadTitleVoiceInput = Effect.fn("chatImport.loadTitleVoiceInput")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const parent = yield* db.chatArchiveMessage
    .findUnique({
      where: { postId },
      select: {
        id: true,
        importId: true,
        teamId: true,
        sourceChannelId: true,
        sourceChannelName: true,
        sourceMessageId: true,
        sourceThreadId: true,
        threadTitle: true,
        plainText: true,
        author: { select: AUTHOR_SELECT },
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const authored = pipe(
    parent,
    Option.filter(({ threadTitle }) => threadTitle === null),
    Option.flatMap((row) =>
      Option.map(Option.fromNullable(row.author), (person) => ({ message: row, author: person })),
    ),
  );

  if (Option.isNone(authored)) return Option.none<TitleVoiceInput>();

  const { message, author } = authored.value;
  const channel = yield* db.chatImportChannel.findUnique({
    where: {
      importId_sourceChannelId: {
        importId: message.importId,
        sourceChannelId: message.sourceChannelId,
      },
    },
    select: { purpose: true, foldedPostId: true },
  });
  const folded = Option.filter(
    Option.fromNullable(channel),
    ({ foldedPostId }) => foldedPostId === postId,
  );
  const replies = yield* Option.match(folded, {
    onNone: () =>
      db.chatArchiveMessage.findMany({
        where: {
          importId: message.importId,
          sourceChannelId: message.sourceChannelId,
          sourceThreadId: threadIdOf(message),
          kind: { in: ["threadReply", "broadcast"] },
          author: { isBot: false },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: TITLE_VOICE_REPLY_COUNT,
        select: REPLY_SELECT,
      }),
    onSome: () =>
      db.chatArchiveMessage.findMany({
        where: { comment: { is: { postId } }, author: { isBot: false } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: FOLDED_TITLE_VOICE_REPLY_COUNT,
        select: REPLY_SELECT,
      }),
  });
  const firstMessage = Option.match(folded, {
    onNone: () => message.plainText.trim(),
    onSome: ({ purpose }) =>
      Array.join(
        Array.filter([purpose.trim(), message.plainText.trim()], String.isNonEmpty),
        "\n\n",
      ),
  });
  const sample = yield* db.chatArchiveMessage.findMany({
    where: {
      authorId: author.id,
      teamId: message.teamId,
      id: { not: message.id },
      plainText: { not: "" },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: TITLE_VOICE_SAMPLE_POOL,
    select: { plainText: true },
  });

  return Option.some<TitleVoiceInput>({
    authorName: personName(author),
    channelName: `#${message.sourceChannelName}`,
    firstMessage: clipText(firstMessage, TITLE_VOICE_MESSAGE_MAX_CHARS),
    replies: pipe(
      replies,
      Array.filter(({ plainText }) => plainText.trim().length > 0),
      Array.map((reply) => ({
        from: Option.match(Option.fromNullable(reply.author), {
          onNone: () => "someone",
          onSome: personName,
        }),
        byAuthor: reply.author?.id === author.id,
        text: clipText(reply.plainText.trim(), TITLE_VOICE_REPLY_MAX_CHARS),
      })),
    ),
    voiceSample: boundVoiceSample(Array.map(sample, ({ plainText }) => plainText)),
  });
});

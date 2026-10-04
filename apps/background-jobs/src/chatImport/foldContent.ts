import type { PromotionFile, PromotionMessage } from "#chatImport/promotionContent";
import { buildFoldedBody, foldedTitleText } from "@reintersect/chat-import/fold";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Option } from "effect";
import { buildThreadDocuments, validTitleDocument } from "#chatImport/promotionContent";

export interface FoldChannelText {
  readonly name: string;
  readonly purpose: string;
  readonly topic: string;
}

export interface PinnedUpdate {
  readonly plainText: string;
  readonly createdAt: Date;
}

interface BuildFoldDocumentsOptions {
  readonly channel: FoldChannelText;
  readonly kickoff: PromotionMessage;
  readonly replies: ReadonlyArray<PromotionMessage>;
  readonly files: ReadonlyArray<PromotionFile>;
  readonly pinned: ReadonlyArray<PinnedUpdate>;
}

export const buildFoldDocuments = Effect.fn("chatImport.buildFoldDocuments")(function* ({
  channel,
  kickoff,
  replies,
  files,
  pinned,
}: BuildFoldDocumentsOptions) {
  const thread = yield* buildThreadDocuments({
    parent: kickoff,
    threadTitle: Option.none(),
    replies,
    files,
  });

  if (Option.isNone(thread)) return Option.none();

  const { title: kickoffTitle, content: kickoffContent, replies: replyDocuments } = thread.value;
  const title = yield* validTitleDocument(
    foldedTitleText({ name: channel.name, purpose: channel.purpose }),
  ).pipe(Effect.orElseSucceed(() => kickoffTitle));
  const content = yield* validateTiptapDocument({
    type: "posts",
    document: buildFoldedBody({
      purpose: channel.purpose,
      topic: channel.topic,
      kickoff: kickoffContent,
      keyUpdates: Array.map(pinned, ({ plainText, createdAt }) => ({
        plainText,
        createdAtMs: createdAt.getTime(),
      })),
    }),
  }).pipe(Effect.orElseSucceed(() => kickoffContent));

  return Option.some({ title, content, replies: replyDocuments });
});

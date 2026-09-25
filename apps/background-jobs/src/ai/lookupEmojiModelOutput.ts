import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import type { LookupEmoji } from "#ai/tools/lookupEmoji";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { type EmojiModelImageMediaType, readEmojiModelImage } from "#emoji/emojiModelImage";
import { CustomEmojiNotFoundError } from "#emoji/lookupCustomEmoji";

export const LOOKUP_EMOJI_IMAGE_FAILED_NOTE =
  "The image could not be loaded; rely on the description.";

const EMOJI_IMAGE_EXTENSIONS = {
  "image/png": "png",
  "image/webp": "webp",
  "image/jpeg": "jpg",
} satisfies Record<EmojiModelImageMediaType, string>;

const loadEmojiModelImage = Effect.fn("ai.lookupEmojiModelOutput.loadImage")(function* (
  emojiId: string,
) {
  const user = yield* CurrentUser;
  const db = yield* PrismaService;

  const row = yield* db.customEmoji.findFirst({
    where: { id: emojiId, organizationId: user.orgId },
    select: { image: true, imageAnimated: true, imageTransformedAt: true },
  });
  const source = yield* Option.match(Option.fromNullable(row), {
    onNone: () => Effect.fail(new CustomEmojiNotFoundError({ reference: emojiId })),
    onSome: Effect.succeed,
  });

  return yield* readEmojiModelImage(source);
});

type LookupEmojiEntry = Tool.SuccessEncoded<typeof LookupEmoji>["results"][number];

type ToolFilePart = Extract<
  Extract<ToolResultOutput, { type: "content" }>["value"][number],
  { type: "file" }
>;

const loadEntryFile = (entry: LookupEmojiEntry) =>
  loadEmojiModelImage(entry.id).pipe(
    Effect.map(({ bytes, mediaType }) => ({
      entry,
      file: Option.some<ToolFilePart>({
        type: "file",
        mediaType,
        filename: `${entry.name}.${EMOJI_IMAGE_EXTENSIONS[mediaType]}`,
        data: { type: "data", data: bytes },
      }),
    })),
    Effect.catchAll((error) =>
      Effect.logWarning("Custom emoji image unavailable for the model", { cause: error }).pipe(
        Effect.as({
          entry: { ...entry, delivery: "text" as const, note: LOOKUP_EMOJI_IMAGE_FAILED_NOTE },
          file: Option.none<ToolFilePart>(),
        }),
      ),
    ),
  );

export const lookupEmojiModelOutput = Effect.fn("ai.lookupEmojiModelOutput")(function* (
  output: Tool.SuccessEncoded<typeof LookupEmoji>,
) {
  const loaded = yield* Effect.forEach(
    output.results,
    (entry) =>
      entry.delivery === "native"
        ? loadEntryFile(entry)
        : Effect.succeed({ entry, file: Option.none<ToolFilePart>() }),
    { concurrency: "unbounded" },
  );
  const json = { ...output, results: Array.map(loaded, ({ entry }) => entry) };
  const files = Array.getSomes(Array.map(loaded, ({ file }) => file));

  if (!Array.isNonEmptyReadonlyArray(files)) {
    return { type: "json" as const, value: json } satisfies ToolResultOutput;
  }

  return {
    type: "content" as const,
    value: [{ type: "text" as const, text: JSON.stringify(json) }, ...files],
  } satisfies ToolResultOutput;
});

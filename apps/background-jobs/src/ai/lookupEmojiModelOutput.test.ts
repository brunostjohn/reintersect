import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import { EmojiImageUnavailableError, readEmojiModelImage } from "#emoji/emojiModelImage";
import { LOOKUP_EMOJI_IMAGE_FAILED_NOTE, lookupEmojiModelOutput } from "./lookupEmojiModelOutput";

vi.mock(import("#emoji/emojiModelImage"), async (importOriginal) => ({
  ...(await importOriginal()),
  readEmojiModelImage: vi.fn(),
}));

const rowFor = (id: string) => ({
  image: `https://cdn.example/emoji/${id}.gif`,
  imageAnimated: true,
  imageTransformedAt: null,
});

const partyParrot = {
  reference: ":partyparrot:",
  id: "e-1",
  name: "partyparrot",
  aliases: [],
  description: "we shipped",
  describedBy: "team" as const,
  animated: true,
  source: { kind: "workspace" as const },
  removed: false,
  delivery: "native" as const,
};

const shipIt = {
  ...partyParrot,
  reference: "shipit",
  id: "e-2",
  name: "shipit",
  description: "a squirrel",
  describedBy: "generated" as const,
  animated: false,
};

const output = { results: [partyParrot, shipIt], notFound: [":tada:"] };

const fixture = (stored = true) => {
  const findFirst = vi.fn(({ where }: { where: { id: string } }) =>
    Effect.succeed(stored ? rowFor(where.id) : null),
  );

  return {
    findFirst,
    layer: Layer.mergeAll(
      Layer.succeed(PrismaService, { customEmoji: { findFirst } } as never),
      Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
      Layer.succeed(S3Service, {} as never),
    ),
  };
};

const readImage = vi.mocked(readEmojiModelImage);

type ImageRead = ReturnType<typeof readEmojiModelImage>;

const serveImages = (byId: Record<string, ImageRead>) =>
  readImage.mockImplementation(({ image }) =>
    Object.entries(byId).reduce<ImageRead>(
      (served, [id, read]) => (rowFor(id).image === image ? read : served),
      Effect.die(`unexpected image ${image}`),
    ),
  );

const imageRead = (bytes: ReadonlyArray<number>, mediaType: "image/png" | "image/webp") =>
  Effect.succeed({ bytes: new Uint8Array(bytes), mediaType });

describe("lookupEmojiModelOutput", () => {
  beforeEach(() => {
    readImage.mockReset();
  });

  it.effect("attaches one native file part per emoji, in result order", () => {
    const test = fixture();

    serveImages({
      "e-1": imageRead([1, 2, 3], "image/png"),
      "e-2": imageRead([4, 5], "image/webp"),
    });

    return Effect.gen(function* () {
      const result = yield* lookupEmojiModelOutput(output);

      expect(result).toStrictEqual({
        type: "content",
        value: [
          { type: "text", text: JSON.stringify(output) },
          {
            type: "file",
            mediaType: "image/png",
            filename: "partyparrot.png",
            data: { type: "data", data: new Uint8Array([1, 2, 3]) },
          },
          {
            type: "file",
            mediaType: "image/webp",
            filename: "shipit.webp",
            data: { type: "data", data: new Uint8Array([4, 5]) },
          },
        ],
      });
      expect(readImage).toHaveBeenCalledWith(rowFor("e-1"));
      expect(test.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "e-1", organizationId: "org-1" } }),
      );
      expect(test.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "e-2", organizationId: "org-1" } }),
      );
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("downgrades only the entry whose image cannot be loaded", () => {
    const test = fixture();

    serveImages({
      "e-1": Effect.fail(
        new EmojiImageUnavailableError({ image: rowFor("e-1").image, reason: "missing" }),
      ),
      "e-2": imageRead([4, 5], "image/webp"),
    });

    return Effect.gen(function* () {
      const result = yield* lookupEmojiModelOutput(output);
      const downgraded = {
        ...output,
        results: [
          { ...partyParrot, delivery: "text", note: LOOKUP_EMOJI_IMAGE_FAILED_NOTE },
          shipIt,
        ],
      };

      expect(result).toStrictEqual({
        type: "content",
        value: [
          { type: "text", text: JSON.stringify(downgraded) },
          {
            type: "file",
            mediaType: "image/webp",
            filename: "shipit.webp",
            data: { type: "data", data: new Uint8Array([4, 5]) },
          },
        ],
      });
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("returns JSON when no image could be loaded", () => {
    const test = fixture(false);
    const single = { results: [partyParrot], notFound: [] };

    return Effect.gen(function* () {
      const result = yield* lookupEmojiModelOutput(single);

      expect(result).toStrictEqual({
        type: "json",
        value: {
          results: [{ ...partyParrot, delivery: "text", note: LOOKUP_EMOJI_IMAGE_FAILED_NOTE }],
          notFound: [],
        },
      });
      expect(readImage).not.toHaveBeenCalled();
    }).pipe(Effect.provide(test.layer));
  });

  it.effect("passes text delivery through as JSON without loading any image", () => {
    const test = fixture();
    const textOutput = {
      results: [
        { ...partyParrot, delivery: "text" as const, note: "text only" },
        { ...shipIt, delivery: "text" as const, note: "text only" },
      ],
      notFound: [],
    };

    return Effect.gen(function* () {
      const result = yield* lookupEmojiModelOutput(textOutput);

      expect(result).toStrictEqual({ type: "json", value: textOutput });
      expect(test.findFirst).not.toHaveBeenCalled();
      expect(readImage).not.toHaveBeenCalled();
    }).pipe(Effect.provide(test.layer));
  });
});

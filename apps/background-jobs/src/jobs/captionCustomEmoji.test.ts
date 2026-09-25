import type { CustomEmoji } from "@reintersect/database";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CUSTOM_EMOJI_CAPTION_MAX_LENGTH } from "@reintersect/effect/schema";
import { AiObservability, S3Service } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { CaptionError } from "#assets/caption";
import { EmojiImageUnavailableError } from "#emoji/emojiModelImage";
import { CaptionCustomEmoji } from "#jobs/captionCustomEmoji";
import { jobs } from "#jobsList";

const fakes = vi.hoisted(() => ({
  caption: vi.fn(),
  readImage: vi.fn(),
}));

vi.mock("#assets/caption", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#assets/caption")>()),
  captionEmojiImage: fakes.caption,
}));

vi.mock("#emoji/emojiModelImage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#emoji/emojiModelImage")>()),
  readEmojiModelImage: fakes.readImage,
}));

const IMAGE_KEY = "customEmoji/emoji-1/abc.png";

const MODEL_IMAGE = { bytes: new Uint8Array([1, 2, 3]), mediaType: "image/webp" };

type CaptionRow = Pick<
  CustomEmoji,
  | "captionedAt"
  | "deletedAt"
  | "id"
  | "image"
  | "imageAnimated"
  | "imageTransformedAt"
  | "name"
  | "organizationId"
>;

const ROW: CaptionRow = {
  id: "emoji-1",
  organizationId: "org-1",
  name: "party_parrot",
  image: IMAGE_KEY,
  imageAnimated: false,
  imageTransformedAt: new Date(0),
  deletedAt: null,
  captionedAt: null,
};

const makePrisma = (row: Partial<CaptionRow> | null, matched = 1) => {
  const findUnique = vi.fn(() => Effect.succeed(row === null ? null : { ...ROW, ...row }));
  const updateMany = vi.fn(() => Effect.succeed({ count: matched }));
  const layer = Layer.succeed(PrismaService, {
    customEmoji: { findUnique, updateMany },
  } as never);

  return { findUnique, layer, updateMany };
};

const FakedCaptionDependencies = Layer.mergeAll(
  Layer.succeed(AiObservability, {} as never),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(S3Service, {} as never),
);

const runJob = (prisma: ReturnType<typeof makePrisma>) =>
  CaptionCustomEmoji.run({ id: "emoji-1" }, Option.none()).pipe(
    Effect.provide(Layer.merge(prisma.layer, FakedCaptionDependencies)),
  );

const reset = (options: {
  readonly caption?: Effect.Effect<Option.Option<string>, CaptionError>;
  readonly image?: Effect.Effect<typeof MODEL_IMAGE, EmojiImageUnavailableError>;
}) => {
  fakes.caption.mockReset();
  fakes.readImage.mockReset();
  fakes.caption.mockReturnValue(
    options.caption ?? Effect.succeed(Option.some("A dancing parrot used to celebrate.")),
  );
  fakes.readImage.mockReturnValue(options.image ?? Effect.succeed(MODEL_IMAGE));
};

describe("CaptionCustomEmoji", () => {
  it.effect("captions a transformed emoji and writes against the captioned image", () =>
    Effect.gen(function* () {
      reset({});
      const prisma = makePrisma({});

      yield* runJob(prisma);

      expect(fakes.readImage).toHaveBeenCalledWith(expect.objectContaining({ image: IMAGE_KEY }));
      expect(fakes.caption).toHaveBeenCalledWith({ ...MODEL_IMAGE, name: "party_parrot" });
      expect(prisma.updateMany).toHaveBeenCalledWith({
        where: { id: "emoji-1", image: IMAGE_KEY },
        data: { caption: "A dancing parrot used to celebrate.", captionedAt: new Date(0) },
      });
    }),
  );

  it.effect.each<{ readonly label: string; readonly row: Partial<CaptionRow> | null }>([
    { label: "a missing row", row: null },
    { label: "a removed emoji", row: { deletedAt: new Date(0) } },
    { label: "an untransformed emoji", row: { imageTransformedAt: null } },
    { label: "an emoji that already has a caption", row: { captionedAt: new Date(0) } },
  ])("skips $label without reading its image", ({ row }) =>
    Effect.gen(function* () {
      reset({});
      const prisma = makePrisma(row);

      yield* runJob(prisma);

      expect(fakes.readImage).not.toHaveBeenCalled();
      expect(fakes.caption).not.toHaveBeenCalled();
      expect(prisma.updateMany).not.toHaveBeenCalled();
    }),
  );

  it.effect("writes nothing when captioning is switched off", () =>
    Effect.gen(function* () {
      reset({ caption: Effect.succeed(Option.none()) });
      const prisma = makePrisma({});

      yield* runJob(prisma);

      expect(prisma.updateMany).not.toHaveBeenCalled();
    }),
  );

  it.effect("fails so the queue retries when the model cannot caption", () =>
    Effect.gen(function* () {
      reset({ caption: Effect.fail(new CaptionError({ message: "Could not caption" })) });
      const prisma = makePrisma({});

      const error = yield* Effect.flip(runJob(prisma));

      expect(error).toMatchObject({ _tag: "CaptionError" });
      expect(prisma.updateMany).not.toHaveBeenCalled();
    }),
  );

  it.effect.each(["external", "missing", "decode"] as const)(
    "succeeds without captioning when the image is %s",
    (reason) =>
      Effect.gen(function* () {
        reset({
          image: Effect.fail(new EmojiImageUnavailableError({ image: IMAGE_KEY, reason })),
        });
        const prisma = makePrisma({});

        yield* runJob(prisma);

        expect(fakes.caption).not.toHaveBeenCalled();
        expect(prisma.updateMany).not.toHaveBeenCalled();
      }),
  );

  it.effect("stores a blank caption as null while still stamping captionedAt", () =>
    Effect.gen(function* () {
      reset({ caption: Effect.succeed(Option.some("   \n ")) });
      const prisma = makePrisma({});

      yield* runJob(prisma);

      expect(prisma.updateMany).toHaveBeenCalledWith({
        where: { id: "emoji-1", image: IMAGE_KEY },
        data: { caption: null, captionedAt: new Date(0) },
      });
    }),
  );

  it.effect("trims and clamps an over-long caption by code points", () =>
    Effect.gen(function* () {
      const long = "🦜".repeat(CUSTOM_EMOJI_CAPTION_MAX_LENGTH + 10);
      reset({ caption: Effect.succeed(Option.some(`  ${long}  `)) });
      const prisma = makePrisma({});

      yield* runJob(prisma);

      expect(prisma.updateMany).toHaveBeenCalledWith({
        where: { id: "emoji-1", image: IMAGE_KEY },
        data: {
          caption: "🦜".repeat(CUSTOM_EMOJI_CAPTION_MAX_LENGTH),
          captionedAt: new Date(0),
        },
      });
    }),
  );

  it.effect("succeeds when the image changed before the caption was written", () =>
    Effect.gen(function* () {
      reset({});
      const prisma = makePrisma({}, 0);

      yield* runJob(prisma);

      expect(prisma.updateMany).toHaveBeenCalledTimes(1);
    }),
  );

  it("registers the caption-custom-emoji job", () => {
    expect(jobs.map(({ id }) => id)).toContain("caption-custom-emoji");
  });
});

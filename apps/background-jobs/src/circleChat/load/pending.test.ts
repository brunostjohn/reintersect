import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { ConfigProvider, Duration, Effect, Fiber, Layer, TestClock } from "effect";
import { type Mock, vi } from "vitest";
import { PENDING_DERIVATION_REVISION } from "#assets/deriveAsset";
import {
  awaitDescriptions,
  DESCRIPTION_WAIT,
  loadPendingDescriptions,
} from "#circleChat/load/pending";

const message = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  authorId: "ada",
  authorKind: "member",
  createdAt: new Date(0).toISOString(),
  text: "look",
  mentions: [],
  references: [],
  attachments: [{ kind: "image", name: "queue.png" }],
  reactions: [],
  source: "native",
  ...extra,
});

const PENDING = [{ commentId: "m1" }];

const captioning = (enabled: boolean) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(
      new Map([
        ["ASSET_CAPTIONING_ENABLED", String(enabled)],
        ["IN_PLAYWRIGHT", "false"],
      ]),
    ),
  );

const CAPTIONING_ON = captioning(true);

const AWAITED_UPLOAD = {
  status: "Uploaded",
  OR: [
    { derivative: { is: null } },
    { derivative: { is: { derivationRevision: PENDING_DERIVATION_REVISION } } },
  ],
};

interface TablesOptions {
  readonly uploads: Mock;
  readonly contexts?: Mock;
}

const tables = ({ uploads, contexts = vi.fn(() => Effect.succeed([])) }: TablesOptions) => ({
  uploads,
  contexts,
  layer: Layer.succeed(PrismaService, {
    fileUpload: { findMany: uploads },
    referenceContext: { findMany: contexts },
  } as never),
});

describe("loadPendingDescriptions", () => {
  it.effect("asks only about recent messages that carry something to describe", () => {
    const { uploads, contexts, layer } = tables({ uploads: vi.fn(() => Effect.succeed(PENDING)) });

    return Effect.gen(function* () {
      yield* TestClock.adjust(Duration.seconds(30));

      const pending = yield* loadPendingDescriptions([
        message("m1"),
        message("m-plain", { attachments: [] }),
        message("m-old", {
          createdAt: new Date(-Duration.toMillis(DESCRIPTION_WAIT)).toISOString(),
        }),
      ]);

      expect(pending).toEqual(["m1"]);
      expect(uploads).toHaveBeenCalledWith({
        where: {
          commentId: { in: ["m1"] },
          ...AWAITED_UPLOAD,
          NOT: [{ mimeType: { startsWith: "video/" } }],
        },
        select: { commentId: true },
      });
      expect(contexts).toHaveBeenCalledWith({
        where: {
          commentId: { in: ["m1"] },
          status: "pending",
          resource: { is: { syncedAt: { not: null }, goneAt: null } },
        },
        select: { commentId: true },
      });
    }).pipe(Effect.provide(layer), CAPTIONING_ON);
  });

  it.effect("leaves images out too while captioning is off", () => {
    const { uploads, layer } = tables({ uploads: vi.fn(() => Effect.succeed([])) });

    return Effect.gen(function* () {
      expect(yield* loadPendingDescriptions([message("m1")])).toEqual([]);
      expect(uploads).toHaveBeenCalledWith({
        where: {
          commentId: { in: ["m1"] },
          ...AWAITED_UPLOAD,
          NOT: [{ mimeType: { startsWith: "video/" } }, { mimeType: { startsWith: "image/" } }],
        },
        select: { commentId: true },
      });
    }).pipe(Effect.provide(layer), captioning(false));
  });
});

describe("awaitDescriptions", () => {
  it.effect("returns at once without asking when nothing is recent", () => {
    const { uploads, layer } = tables({ uploads: vi.fn(() => Effect.succeed(PENDING)) });

    return Effect.gen(function* () {
      yield* TestClock.adjust(Duration.sum(DESCRIPTION_WAIT, Duration.seconds(1)));

      expect(yield* awaitDescriptions([message("m1")])).toBe(false);
      expect(uploads).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer), CAPTIONING_ON);
  });

  it.effect("returns at once when nothing is pending", () => {
    const { uploads, layer } = tables({ uploads: vi.fn(() => Effect.succeed([])) });

    return Effect.gen(function* () {
      expect(yield* awaitDescriptions([message("m1")])).toBe(false);
      expect(uploads).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer), CAPTIONING_ON);
  });

  it.effect("waits for a derivative that lands and reports that it waited", () => {
    const uploads = vi
      .fn()
      .mockReturnValueOnce(Effect.succeed(PENDING))
      .mockReturnValue(Effect.succeed([]));
    const { layer } = tables({ uploads });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(awaitDescriptions([message("m1")]));

      yield* TestClock.adjust(Duration.seconds(3));

      expect(yield* Fiber.join(fiber)).toBe(true);
      expect(uploads).toHaveBeenCalledTimes(2);
    }).pipe(Effect.provide(layer), CAPTIONING_ON);
  });

  it.effect("waits for a reference whose line is still being written", () => {
    const contexts = vi
      .fn()
      .mockReturnValueOnce(Effect.succeed(PENDING))
      .mockReturnValue(Effect.succeed([]));
    const { layer } = tables({ uploads: vi.fn(() => Effect.succeed([])), contexts });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        awaitDescriptions([message("m1", { attachments: [], references: ["github:pr:1"] })]),
      );

      yield* TestClock.adjust(Duration.seconds(3));

      expect(yield* Fiber.join(fiber)).toBe(true);
      expect(contexts).toHaveBeenCalledTimes(2);
    }).pipe(Effect.provide(layer), CAPTIONING_ON);
  });

  it.effect("gives up cleanly once the message is a minute old", () => {
    const uploads = vi.fn(() => Effect.succeed(PENDING));
    const { layer } = tables({ uploads });

    return Effect.gen(function* () {
      const fiber = yield* Effect.fork(awaitDescriptions([message("m1")]));

      yield* TestClock.adjust(Duration.sum(DESCRIPTION_WAIT, Duration.seconds(5)));

      expect(yield* Fiber.join(fiber)).toBe(true);
      expect(uploads.mock.calls.length).toBeGreaterThan(1);
      expect(uploads.mock.calls.length).toBeLessThanOrEqual(40);
    }).pipe(Effect.provide(layer), CAPTIONING_ON);
  });
});

import { describe, expect, it } from "@effect/vitest";
import { RedisTest, RedisTestLayer } from "@reintersect/effect/test";
import { Clock, Duration, Effect, Option } from "effect";
import {
  createDownloadShareId,
  DOWNLOAD_LINK_EXPIRY,
  downloadLinkKey,
  loadDownloadLink,
  storeDownloadLink,
} from "@/utils/downloadLinks";

const TestLayer = RedisTestLayer;

describe("createDownloadShareId", () => {
  it("should create opaque, unique share ids", () => {
    const first = createDownloadShareId();
    const second = createDownloadShareId();

    expect(first).toMatch(/^[a-z0-9]{24}$/);
    expect(second).toMatch(/^[a-z0-9]{24}$/);
    expect(first).not.toBe(second);
  });
});

describe("storeDownloadLink / loadDownloadLink", () => {
  const entry = {
    fileId: "file-id",
  };

  it.effect(
    "should round-trip an entry through redis",
    Effect.fn(function* () {
      const shareId = createDownloadShareId();

      yield* storeDownloadLink(shareId, entry);
      const loaded = yield* loadDownloadLink(shareId);

      expect(loaded).toStrictEqual(Option.some(entry));
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "should return none for an unknown slug",
    Effect.fn(function* () {
      const loaded = yield* loadDownloadLink("not-a-real-slug");

      expect(loaded).toStrictEqual(Option.none());
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "should set the link expiry on the redis key",
    Effect.fn(function* () {
      const shareId = createDownloadShareId();
      const before = yield* Clock.currentTimeMillis;

      yield* storeDownloadLink(shareId, entry);

      const redis = yield* RedisTest;
      const store = yield* redis.getStore;
      const stored = store.get(downloadLinkKey(shareId));

      expect(stored?.expireAt).toBeDefined();
      expect(stored?.expireAt).toBeGreaterThanOrEqual(
        before + Duration.toMillis(DOWNLOAD_LINK_EXPIRY),
      );
      expect(stored?.expireAt).toBeLessThanOrEqual(
        (yield* Clock.currentTimeMillis) + Duration.toMillis(DOWNLOAD_LINK_EXPIRY),
      );
    }, Effect.provide(TestLayer)),
  );
});

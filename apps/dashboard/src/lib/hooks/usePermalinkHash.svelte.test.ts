import type { PermalinkTarget } from "@reintersect/effect/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAssetPermalink, usePermalinkHash } from "./usePermalinkHash.svelte";

const permalinkMock = vi.hoisted(() => ({
  page: { url: new URL("https://app.reintersect.com/circles/general/conversation/post-1") },
}));

vi.mock("$app/state", () => ({ page: permalinkMock.page }));

const cleanups: (() => void)[] = [];

const at = (hash: string) => {
  permalinkMock.page.url = new URL(
    `https://app.reintersect.com/circles/general/conversation/post-1${hash}`,
  );
};

const idFor = (kind: PermalinkTarget["kind"]) => {
  const result: { id: string | null } = { id: null };
  cleanups.push(
    $effect.root(() => {
      result.id = usePermalinkHash(() => kind).id;
    }),
  );
  return result.id;
};

const assetTarget = () => {
  const result: { current: ReturnType<typeof useAssetPermalink>["current"] } = {
    current: undefined,
  };
  cleanups.push(
    $effect.root(() => {
      result.current = useAssetPermalink().current;
    }),
  );
  return result.current;
};

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

describe("usePermalinkHash", () => {
  it("lands a reply-asset hash on the reply row", () => {
    at("#reply-reply1-asset-file1-p3");

    expect(idFor("reply")).toBe("reply1");
  });

  it("lands a subreply-asset hash on the subreply row", () => {
    at("#reply-parent1-subreply-child1-asset-file1");

    expect(idFor("reply")).toBe("child1");
  });

  it("targets no reply row for a bare asset hash", () => {
    at("#asset-file1-p2");

    expect(idFor("reply")).toBeNull();
    expect(idFor("agentMessage")).toBeNull();
  });

  it("keeps plain reply hashes", () => {
    at("#reply-reply1");

    expect(idFor("reply")).toBe("reply1");
  });

  it("lands a circle chat hash on the chat message and nowhere else", () => {
    at("#chat-chatmsg1");

    expect(idFor("chatMessage")).toBe("chatmsg1");
    expect(idFor("message")).toBeNull();
    expect(idFor("reply")).toBeNull();
  });
});

describe("useAssetPermalink", () => {
  it("parses a bare asset hash with its 1-based page", () => {
    at("#asset-file1-p2");

    expect(assetTarget()).toStrictEqual({ kind: "asset", fileUploadId: "file1", page: 2 });
  });

  it("carries the reply of a reply-asset hash", () => {
    at("#reply-reply1-asset-file1");

    expect(assetTarget()).toStrictEqual({
      kind: "asset",
      fileUploadId: "file1",
      replyId: "reply1",
    });
  });

  it("is undefined for other hashes", () => {
    at("#reply-reply1");

    expect(assetTarget()).toBeUndefined();
  });
});

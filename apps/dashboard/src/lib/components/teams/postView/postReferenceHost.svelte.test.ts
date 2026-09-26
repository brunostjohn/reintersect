import type { useReferenceHost } from "@reintersect/tiptap-svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PostReferenceHostHarness from "./PostReferenceHost.test.svelte";

interface ContextRow {
  hostKey: string;
  externalRef: string;
  why: string;
}

const mocks = vi.hoisted(() => ({
  subscriptions: [] as unknown[],
}));

const references = $state<{ rows: ContextRow[] | undefined }>({ rows: undefined });

vi.mock("@reintersect/zero", () => ({
  queries: {
    referenceContexts: {
      forPost: (args: { postId: string }) => ({ name: "referenceContexts.forPost", args }),
    },
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.subscriptions.push(query());
    return {
      get current() {
        return references.rows;
      },
    };
  },
}));

const mounted: Array<ReturnType<typeof mount>> = [];

const mountHosts = () => {
  const hosts = new Map<string, ReturnType<typeof useReferenceHost>>();
  mounted.push(
    mount(PostReferenceHostHarness, {
      props: { postId: "post-1", onHost: (label, host) => hosts.set(label, host) },
      target: document.body,
    }),
  );
  flushSync();

  return hosts;
};

beforeEach(() => {
  mocks.subscriptions.length = 0;
  references.rows = undefined;
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((harness) => unmount(harness)));
  document.body.innerHTML = "";
});

describe("post reference hosts", () => {
  it("subscribes to the post's reference contexts once for the body and every reply", () => {
    mountHosts();

    expect(mocks.subscriptions).toEqual([
      { name: "referenceContexts.forPost", args: { postId: "post-1" } },
    ]);
  });

  it("keys the body as the post and each reply by its comment id", () => {
    const hosts = mountHosts();

    expect([...hosts].map(([label, host]) => [label, host()?.postId, host()?.hostKey])).toEqual([
      ["post", "post-1", "post"],
      ["reply", "post-1", "comment-1"],
      ["subreply", "post-1", "comment-2"],
    ]);
  });

  it("shares one live context map across hosts", () => {
    const hosts = mountHosts();
    const reply = { hostKey: "comment-1", externalRef: "github:acme/repo#1", why: "Tracks it" };

    expect(hosts.get("post")?.()?.contexts().size).toBe(0);

    references.rows = [
      { hostKey: "post", externalRef: "web:https://example.com/", why: "Background" },
      reply,
    ];
    flushSync();

    expect(hosts.get("reply")?.()?.contexts().get("comment-1:github:acme/repo#1")).toEqual(reply);
    expect(hosts.get("post")?.()?.contexts()).toBe(hosts.get("subreply")?.()?.contexts());
  });
});

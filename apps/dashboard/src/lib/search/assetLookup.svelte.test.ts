import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAssetLookup } from "./assetLookup.svelte";

interface MultiSearchRequest {
  federation: { limit: number };
  queries: { indexUid: string; q: string; filter: string; limit: number }[];
}

interface MultiSearchInit {
  headers: Record<string, string>;
  signal: AbortSignal;
}

const mocks = vi.hoisted(() => {
  const tokens: string[] = [];

  return {
    tokens,
    multiSearch: vi.fn<(request: MultiSearchRequest, init: MultiSearchInit) => Promise<unknown>>(),
  };
});

vi.mock("./meiliClient", () => ({
  getMeilisearchClient: (token: string) => {
    mocks.tokens.push(token);
    return { multiSearch: mocks.multiSearch };
  },
}));

const AUTH = { meilisearchToken: "tenant-token", userId: "user_1" };

const replyAssetHit = {
  id: "file_1",
  kind: "pdf",
  fileName: "report.pdf",
  mimeType: "application/pdf",
  source: "reply",
  teamId: "team_1",
  postId: { id: "post_1", circle: { id: "team_1", name: "Growth", slug: "growth" } },
  commentId: "reply_1",
  _federation: { indexUid: "assets", queriesPosition: 0, weightedRankingScore: 1 },
};

const cleanups: (() => void)[] = [];

interface LookupHandle {
  value: ReturnType<typeof useAssetLookup> | undefined;
}

const lookUp = (assetId: string, enabled = true) => {
  const lookup: LookupHandle = { value: undefined };

  cleanups.push(
    $effect.root(() => {
      lookup.value = useAssetLookup({
        auth: () => AUTH,
        assetId: () => assetId,
        enabled: () => enabled,
        circles: () => [],
      });
    }),
  );
  flushSync();

  return {
    settled: () =>
      vi.waitFor(() => {
        expect(lookup.value?.loading).toBe(false);
        return lookup.value?.current;
      }),
  };
};

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  mocks.multiSearch.mockReset();
  mocks.tokens.length = 0;
});

describe("useAssetLookup", () => {
  it("finds an asset by id under the tenant token and keeps its carrying reply", async () => {
    mocks.multiSearch.mockResolvedValue({ hits: [replyAssetHit] });

    const result = (await lookUp("file_1").settled())?.file;

    expect(mocks.tokens).toEqual(["tenant-token"]);
    expect(mocks.multiSearch).toHaveBeenCalledTimes(1);
    const [request, init] = mocks.multiSearch.mock.calls[0] ?? [];
    expect(request?.queries).toMatchObject([
      { indexUid: "assets", q: "", filter: 'id = "file_1"' },
    ]);
    expect(init?.headers).toEqual({ "X-MS-USER-ID": "user_1" });
    expect(result).toMatchObject({
      id: "file_1",
      title: "report.pdf",
      mimeType: "application/pdf",
      postId: "post_1",
      commentId: "reply_1",
      circleSlug: "growth",
    });
  });

  it("returns nothing when the tenant token hides the asset", async () => {
    mocks.multiSearch.mockResolvedValue({ hits: [] });

    expect(await lookUp("file_1").settled()).toEqual({ assetId: "file_1", file: undefined });
  });

  it("settles without searching for an id that could break the filter, and idles while disabled", async () => {
    expect(await lookUp("file_1", false).settled()).toBeUndefined();
    expect(await lookUp('file" OR id != "x').settled()).toEqual({ assetId: 'file" OR id != "x' });
    expect(mocks.multiSearch).not.toHaveBeenCalled();
  });
});

import type { IntegrationBlockDataAdapter } from "@reintersect/tiptap-svelte/integrationBlocks";
import type { HostedBlockSource, HostedIntegrationBlocks } from "./integrationBlockRows";
import { Array } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { provideZeroIntegrationBlockData } from "./integrationBlockData.svelte";
import { IntegrationBlockPreviews } from "./integrationBlockPreviews.svelte";

interface QueryCall {
  readonly name: string;
}

const env = vi.hoisted(() => ({
  live: false,
  hosted: undefined as (() => HostedIntegrationBlocks | undefined) | undefined,
  getters: [] as ReadonlyArray<() => QueryCall | undefined>,
  adapter: undefined as IntegrationBlockDataAdapter | undefined,
}));

vi.mock("svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte")>()),
  getContext: (key: symbol) =>
    key === Symbol.for("@reintersect/dashboard/hosted-integration-blocks") ? env.hosted : undefined,
  setContext: vi.fn(),
}));

vi.mock("@reintersect/tiptap-svelte", () => ({
  fallbackWhenNotFound: <T>(primary: T) => primary,
  useRichContentInteractive: () => ({
    get current() {
      return env.live;
    },
  }),
}));

vi.mock("@reintersect/tiptap-svelte/integrationBlocks", () => ({
  setIntegrationBlockDataAdapter: (adapter: IntegrationBlockDataAdapter) => {
    env.adapter = adapter;
  },
}));

vi.mock("@reintersect/zero", () => {
  const call = (name: string) => () => ({ name });

  return {
    queries: {
      circles: { myCircles: call("circles.myCircles") },
      integrationBlocks: {
        byId: call("integrationBlocks.byId"),
        viewerValues: call("integrationBlocks.viewerValues"),
        tallies: call("integrationBlocks.tallies"),
      },
      integrationBlockMirrors: { byId: call("integrationBlockMirrors.byId") },
      people: { typersMembers: call("people.typersMembers") },
    },
  };
});

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ context: { memberId: "member-1" } }),
  useZeroQuery: (getter: () => QueryCall | undefined) => {
    env.getters = [...env.getters, getter];

    return { current: undefined, details: { type: "unknown" } };
  },
}));

vi.mock("$lib/hooks", () => ({
  useOrgPermissions: () => ({ member: undefined, hasRole: () => false }),
}));

vi.mock("$lib/utils", () => ({ wrapApollo: (key?: string | null) => key ?? undefined }));

const BLOCK: HostedBlockSource = {
  id: "block-1",
  revision: 0,
  final: false,
  tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Deploy" }, content: [] },
  summary: "Deploy",
  reopenable: false,
  teamId: "team-1",
  createdByMemberId: "member-2",
  staleAfter: null,
  updatedAt: 1,
  audienceSlots: [],
  viewerValues: [],
  tallies: [],
};

const subscribed = () =>
  Array.filterMap(env.getters, (getter) => Array.head(Array.fromNullable(getter()?.name)));

const mountBlock = (blockId: string) => {
  const args = () => ({ blockId });

  provideZeroIntegrationBlockData(new IntegrationBlockPreviews());

  const { adapter } = env;
  if (adapter === undefined) throw new Error("No block data adapter");

  const block = adapter.useBlock(args);

  adapter.useViewerValues(args);
  adapter.useTallies(args);

  return block;
};

afterEach(() => {
  env.live = false;
  env.hosted = undefined;
  env.getters = [];
  env.adapter = undefined;
});

describe("provideZeroIntegrationBlockData", () => {
  it("reads a preloaded block without subscribing until its row goes live", () => {
    env.hosted = () => ({ blocks: [BLOCK], mirrors: [] });

    const dispose = $effect.root(() => {
      const block = mountBlock(BLOCK.id);

      expect(block.current?.id).toBe(BLOCK.id);
      expect(block.status).toBe("complete");
      expect(subscribed()).toEqual(["circles.myCircles"]);

      env.live = true;

      expect(subscribed()).toEqual([
        "circles.myCircles",
        "integrationBlocks.byId",
        "integrationBlocks.viewerValues",
        "integrationBlocks.tallies",
      ]);
    });

    dispose();
  });

  it("keeps reading a block the page did not preload, live or not", () => {
    env.hosted = () => ({ blocks: [], mirrors: [] });

    const dispose = $effect.root(() => {
      mountBlock(BLOCK.id);

      expect(subscribed()).toEqual([
        "circles.myCircles",
        "integrationBlocks.byId",
        "integrationBlocks.viewerValues",
        "integrationBlocks.tallies",
      ]);
    });

    dispose();
  });
});

import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";
import { REINTERSECT_MENTION_ID } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ReintersectMentionItems } from "$lib/mentions/reintersectMention.svelte";
import CircleChatComposer from "./CircleChatComposer.svelte";

interface ComposerProps {
  readonly reintersect: ReintersectMentionOptions;
}

interface CircleConnection {
  complete: boolean;
  identity: { readonly live: boolean } | undefined;
}

const mocks = vi.hoisted(() => ({
  composer: undefined as ComposerProps | undefined,
  connection: { complete: true, identity: undefined } as CircleConnection,
  flag: { flagValue: true },
  gate: { blockedBy: undefined as "none" | "stale" | undefined },
  capture: vi.fn(),
}));

vi.mock("./ChatComposer.svelte", () => ({
  default: (_anchor: unknown, props: ComposerProps) => {
    mocks.composer = props;
  },
}));
vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: () => mocks.connection,
}));
vi.mock("$lib/components/mentionShareGate", () => ({
  MentionShareGate: () => undefined,
  useMentionShareGate: () => ({ guard: vi.fn() }),
}));
vi.mock("$lib/components/agents/hooks", () => ({ useModelProviderGate: () => mocks.gate }));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({ useFeatureFlag: () => mocks.flag }));
vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lower: "agent", lowerPlural: "agents" }),
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("@reintersect/tiptap-svelte", () => ({ setMentionPinnedItems: vi.fn() }));

const openComposer = (postId?: string) => {
  const composer = mount(CircleChatComposer, {
    target: document.body,
    props: { teamId: "team-launch", circleName: "Launch", postId, autofocus: false },
  });
  onTestFinished(() => unmount(composer));
  flushSync();

  if (!mocks.composer) throw new Error("The circle composer did not render the chat composer");

  const options = mocks.composer.reintersect;
  const holder: { items?: ReintersectMentionItems } = {};
  const cleanup = $effect.root(() => {
    holder.items = new ReintersectMentionItems(options);
  });
  onTestFinished(cleanup);
  flushSync();

  if (!holder.items) throw new Error("Missing Reintersect mention items");

  return holder.items;
};

const pick = (reintersect: ReintersectMentionItems) => {
  const [item] = reintersect.items;

  if (!item) throw new Error("Reintersect was not offered");

  reintersect.onInserted(item, "picked");
};

const offeredIds = (reintersect: ReintersectMentionItems) =>
  reintersect.items.map((item) => item.id);

beforeEach(() => {
  mocks.composer = undefined;
  mocks.connection = { complete: true, identity: undefined };
  mocks.flag.flagValue = true;
  mocks.gate.blockedBy = undefined;
});

describe("CircleChatComposer @Reintersect mention", () => {
  it("offers Reintersect in the circle chat composer and reports the circle chat surface", () => {
    const reintersect = openComposer();

    expect(reintersect.items.map((item) => item.id)).toEqual([REINTERSECT_MENTION_ID]);

    pick(reintersect);

    expect(mocks.capture).toHaveBeenCalledWith("reintersect_mention_inserted", {
      mention_surface: "circle_chat",
      editing: false,
      model_ready: true,
      method: "picked",
    });
  });

  it("offers Reintersect in the pane composer and reports the pane surface", () => {
    const reintersect = openComposer("post-pricing");

    expect(reintersect.items.map((item) => item.id)).toEqual([REINTERSECT_MENTION_ID]);

    pick(reintersect);

    expect(mocks.capture).toHaveBeenCalledWith("reintersect_mention_inserted", {
      mention_surface: "circle_chat_pane",
      editing: false,
      model_ready: true,
      method: "picked",
    });
  });

  it("keeps Reintersect selectable in a circle when no model is connected", () => {
    mocks.gate.blockedBy = "none";

    const reintersect = openComposer();

    expect(reintersect.items.map((item) => item.id)).toEqual([REINTERSECT_MENTION_ID]);
    expect(reintersect.modelReady).toBe(false);
  });

  it.each([
    ["circle chat", undefined],
    ["pane", "post-pricing"],
  ] as const)(
    "offers nothing in the %s composer when the circle agent flag is off",
    (_composer, postId) => {
      mocks.flag.flagValue = false;

      const reintersect = openComposer(postId);

      expect(reintersect.items).toEqual([]);
    },
  );

  it.each([
    ["circle chat", undefined],
    ["pane", "post-pricing"],
  ] as const)(
    "offers nothing in the %s composer of a circle connected to Slack or Discord",
    (_composer, postId) => {
      mocks.connection = { complete: true, identity: { live: true } };

      expect(offeredIds(openComposer(postId))).toEqual([]);
    },
  );

  it("offers nothing until the circle's connection is known", () => {
    const connection = $state<CircleConnection>({ complete: false, identity: undefined });
    mocks.connection = connection;

    const reintersect = openComposer();

    expect(offeredIds(reintersect)).toEqual([]);

    flushSync(() => {
      connection.complete = true;
    });

    expect(offeredIds(reintersect)).toEqual([REINTERSECT_MENTION_ID]);
  });

  it("offers Reintersect again once the circle's connection ended", () => {
    mocks.connection = { complete: true, identity: { live: false } };

    expect(offeredIds(openComposer("post-pricing"))).toEqual([REINTERSECT_MENTION_ID]);
  });
});

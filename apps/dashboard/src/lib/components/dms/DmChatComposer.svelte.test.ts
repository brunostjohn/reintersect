import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";
import { REINTERSECT_MENTION_ID } from "@reintersect/tiptap/isomorphic";
import { flushSync, mount, unmount } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ReintersectMentionItems } from "$lib/mentions/reintersectMention.svelte";
import DmChatComposer from "./DmChatComposer.svelte";

interface ComposerProps {
  readonly reintersect: ReintersectMentionOptions;
}

interface CircleChatFlag {
  flagValue: boolean | undefined;
}

const CIRCLE_CHAT_FLAG_VALUES = { on: true, off: false, unresolved: undefined } as const;

interface OpenOptions {
  readonly partnerId?: string;
  readonly circleChat?: keyof typeof CIRCLE_CHAT_FLAG_VALUES;
}

const mocks = vi.hoisted(() => ({
  viewerId: "member-sam",
  composer: undefined as ComposerProps | undefined,
  circleChatFlag: { flagValue: true } as CircleChatFlag,
  circleAgentFlag: { flagValue: true },
  gate: { blockedBy: undefined as "none" | "stale" | undefined },
  capture: vi.fn(),
}));

vi.mock("$lib/components/circleChat/composer/ChatComposer.svelte", () => ({
  default: (_anchor: unknown, props: ComposerProps) => {
    mocks.composer = props;
  },
}));
vi.mock("$lib/components/circleChat/chat/chatInteraction.svelte", () => ({
  useChatInteraction: () => ({
    replyTarget: null,
    clearReply: () => undefined,
    editLastOwnMessage: () => false,
    bindComposer: () => () => undefined,
  }),
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: mocks.viewerId }),
}));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => mocks.circleChatFlag,
}));
vi.mock("$lib/components/agents/hooks", () => ({ useModelProviderGate: () => mocks.gate }));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => mocks.circleAgentFlag,
}));
vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lower: "agent", lowerPlural: "agents" }),
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("@reintersect/tiptap-svelte", () => ({ setMentionPinnedItems: vi.fn() }));

const openComposer = ({ partnerId = "member-alex", circleChat = "on" }: OpenOptions = {}) => {
  const circleChatFlag = $state<CircleChatFlag>({
    flagValue: CIRCLE_CHAT_FLAG_VALUES[circleChat],
  });
  mocks.circleChatFlag = circleChatFlag;

  const composer = mount(DmChatComposer, {
    target: document.body,
    props: { partnerId, partnerName: "Alex", autofocus: false },
  });
  onTestFinished(() => unmount(composer));
  flushSync();

  if (!mocks.composer) throw new Error("The DM composer did not render the chat composer");

  const options = mocks.composer.reintersect;
  const holder: { items?: ReintersectMentionItems } = {};
  const cleanup = $effect.root(() => {
    holder.items = new ReintersectMentionItems(options);
  });
  onTestFinished(cleanup);
  flushSync();

  if (!holder.items) throw new Error("Missing Reintersect mention items");

  return { reintersect: holder.items, circleChatFlag };
};

const offeredIds = (reintersect: ReintersectMentionItems) =>
  reintersect.items.map((item) => item.id);

beforeEach(() => {
  mocks.composer = undefined;
  mocks.circleAgentFlag.flagValue = true;
  mocks.gate.blockedBy = undefined;
});

describe("DmChatComposer @Reintersect mention", () => {
  it("offers Reintersect in a DM with someone else and reports the DM surface", () => {
    const { reintersect } = openComposer();
    const [item] = reintersect.items;

    if (!item) throw new Error("Reintersect was not offered");

    reintersect.onInserted(item, "typed");

    expect(item.id).toBe(REINTERSECT_MENTION_ID);
    expect(mocks.capture).toHaveBeenCalledWith("reintersect_mention_inserted", {
      mention_surface: "dm",
      editing: false,
      model_ready: true,
      method: "typed",
    });
  });

  it("keeps Reintersect selectable in a DM when no model is connected", () => {
    mocks.gate.blockedBy = "none";

    const { reintersect } = openComposer();

    expect(offeredIds(reintersect)).toEqual([REINTERSECT_MENTION_ID]);
    expect(reintersect.modelReady).toBe(false);
  });

  it("offers nothing in a DM while circle chat is off for the workspace", () => {
    const { reintersect } = openComposer({ circleChat: "off" });

    expect(offeredIds(reintersect)).toEqual([]);
  });

  it("offers nothing until the circle chat flag resolves, then offers Reintersect", () => {
    const { reintersect, circleChatFlag } = openComposer({ circleChat: "unresolved" });

    expect(offeredIds(reintersect)).toEqual([]);

    flushSync(() => {
      circleChatFlag.flagValue = true;
    });

    expect(offeredIds(reintersect)).toEqual([REINTERSECT_MENTION_ID]);
  });

  it("offers nothing in a note to self", () => {
    const { reintersect } = openComposer({ partnerId: mocks.viewerId });

    expect(offeredIds(reintersect)).toEqual([]);
  });

  it("offers nothing in a DM when the circle agent flag is off", () => {
    mocks.circleAgentFlag.flagValue = false;

    const { reintersect } = openComposer();

    expect(offeredIds(reintersect)).toEqual([]);
  });
});

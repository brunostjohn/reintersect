import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STORY_BUILD_MESSAGE_ID,
  STORY_DEPLOY_GATE,
  STORY_STANDUP_POLL,
  storyInstalls,
  storyPreviewRows,
} from "./appTabStoryFixtures";
import { ConversationApps } from "./conversationApps.svelte";

const zero = vi.hoisted(() => ({
  previews: [] as ReadonlyArray<unknown>,
  installs: [] as ReadonlyArray<unknown>,
  complete: true,
  error: undefined as unknown,
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    agentAppPreviews: { forConversation: () => ({ name: "previews" }) },
    appInstalls: { mine: () => ({ name: "installs" }) },
  },
}));

vi.mock("$lib/components/apps/useIntegrationsFlag.svelte", () => ({
  useIntegrationsFlag: () => ({ state: "enabled", enabled: true }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getter: () => { name: string } | undefined) => ({
    get current() {
      const query = getter();

      if (query === undefined) return undefined;

      return query.name === "previews" ? zero.previews : zero.installs;
    },
    get complete() {
      return zero.complete;
    },
    get error() {
      return zero.error;
    },
    refetch: vi.fn(),
  }),
}));

const BOTH_APPS = [
  { app: STORY_DEPLOY_GATE, versionNumber: 4 },
  { app: STORY_STANDUP_POLL, versionNumber: 2 },
];

const setup = (conversationId = "conversation-apps") => {
  const current = $state({ conversationId });
  const created: ConversationApps[] = [];
  const destroy = $effect.root(() => {
    created.push(new ConversationApps({ conversationId: () => current.conversationId }));
  });
  flushSync();

  const [apps] = created;
  if (!apps) throw new Error("conversation apps were not created");

  return { apps, current, destroy };
};

beforeEach(() => {
  zero.previews = [];
  zero.installs = storyInstalls(BOTH_APPS);
  zero.complete = true;
  zero.error = undefined;
});

describe("ConversationApps", () => {
  it("is absent with no previews and offers the App tab with one", () => {
    const { apps, destroy } = setup();

    expect(apps.availability).toBe("absent");
    expect(apps.tabState).toStrictEqual({ availability: "absent", title: "App" });

    zero.previews = storyPreviewRows([
      { app: STORY_DEPLOY_GATE, versionNumber: 4, messageId: STORY_BUILD_MESSAGE_ID, minute: 1 },
    ]);
    const fresh = setup();

    expect(fresh.apps.availability).toBe("available");
    expect(fresh.apps.tabState).toStrictEqual({ availability: "available", title: "Deploy Gate" });
    destroy();
    fresh.destroy();
  });

  it("stays pending while the previews load, so a restored App tab keeps its place", () => {
    zero.complete = false;
    const { apps, destroy } = setup();

    expect(apps.availability).toBe("pending");
    destroy();
  });

  it("selects the most recent app, follows the switcher, and keeps the choice per conversation", () => {
    zero.previews = storyPreviewRows([
      { app: STORY_STANDUP_POLL, versionNumber: 2, messageId: STORY_BUILD_MESSAGE_ID, minute: 1 },
      { app: STORY_DEPLOY_GATE, versionNumber: 4, messageId: STORY_BUILD_MESSAGE_ID, minute: 2 },
    ]);
    const { apps, current, destroy } = setup();

    expect(apps.tabState.title).toBe("App");
    expect(apps.selected?.appId).toBe(STORY_DEPLOY_GATE.id);

    apps.select(STORY_STANDUP_POLL.id);
    flushSync();

    expect(apps.selected?.appId).toBe(STORY_STANDUP_POLL.id);

    current.conversationId = "conversation-other";
    flushSync();

    expect(apps.selected?.appId).toBe(STORY_DEPLOY_GATE.id);
    destroy();
  });

  it("falls back to the most recent app when the chosen one is gone", () => {
    zero.previews = storyPreviewRows([
      { app: STORY_DEPLOY_GATE, versionNumber: 4, messageId: STORY_BUILD_MESSAGE_ID, minute: 2 },
    ]);
    const { apps, destroy } = setup();

    apps.select(STORY_STANDUP_POLL.id);
    flushSync();

    expect(apps.selected?.appId).toBe(STORY_DEPLOY_GATE.id);
    destroy();
  });

  it("reports a failed load only when no app is known", () => {
    zero.error = { message: "The sync connection dropped" };
    const { apps, destroy } = setup();

    expect(apps.failed).toBe(true);
    expect(apps.availability).toBe("pending");
    destroy();
  });
});

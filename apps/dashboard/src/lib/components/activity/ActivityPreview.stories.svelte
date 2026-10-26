<script module lang="ts">
  import type { ActivityEntry } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ActivityPreviewPlayground from "./ActivityPreviewPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Activity/Preview",
    component: ActivityPreviewPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const CHAT_CIRCLE = { id: "team-1", name: "Product", emoji: "🌱", slug: "product", chat: true };

  const previewEntry = (overrides: Partial<ActivityEntry>): ActivityEntry => ({
    id: "item-1",
    subjectKind: "call",
    subjectId: "call-1",
    reason: "callScheduled",
    actor: null,
    agentKind: null,
    circle: CHAT_CIRCLE,
    postId: null,
    refiledPostId: null,
    phase: null,
    title: "Weekly planning",
    titleByMachine: false,
    verb: null,
    target: null,
    unread: true,
    needsYou: false,
    requestVerbs: [],
    streamKey: null,
    summary: null,
    unavailable: false,
    deleted: false,
    snoozed: false,
    lastEventAt: Date.UTC(2026, 9, 21, 15),
    ...overrides,
  });

  const CALL = previewEntry({});
  const DM = previewEntry({
    subjectKind: "dm",
    subjectId: "member-2",
    reason: "direct",
    actor: { id: "member-2", name: "Fabia Becaus", firstName: "Fabia", image: null },
    circle: null,
    title: null,
  });
  const CONVERSATION = previewEntry({
    subjectKind: "conversation",
    subjectId: "post-1",
    reason: "mentioned",
    postId: "post-1",
    title: "Launch checklist",
  });
  const LEGACY = previewEntry({
    subjectKind: "conversation",
    subjectId: "post-2",
    reason: "mentioned",
    circle: { ...CHAT_CIRCLE, chat: false },
    postId: "post-2",
    title: "Board notes",
    summary: "Can you look over the second section before Friday?",
  });
  const THEIR_PROMISE = previewEntry({
    subjectKind: "promise",
    subjectId: "memory-1",
    reason: "promiseTheirs",
    circle: null,
    title: "Send the signed order form",
    summary: "Due yesterday, from the call with Northwind.",
  });
  const UNAVAILABLE = previewEntry({ unavailable: true });

  const showsSkeleton =
    (selector: string) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(canvasElement.querySelector(selector)).not.toBeNull();
      await expect(canvasElement.querySelector("[data-activity-preview-summary]")).toBeNull();
    };

  const showsSummary = async ({ canvasElement }: PlayContext) => {
    await expect(
      canvasElement.querySelector("[data-activity-preview-summary]")?.textContent,
    ).toContain("Due yesterday");
  };

  const showsPartner = async ({ canvasElement }: PlayContext) => {
    await expect(
      canvasElement.querySelector('[data-activity-preview-skeleton="dm"]'),
    ).not.toBeNull();
    await expect(within(canvasElement).getByRole("heading", { name: "Fabia Becaus" })).toBeTruthy();
  };

  const showsUnavailable = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelector("[data-activity-unavailable]")).not.toBeNull();
  };
</script>

<Story
  name="Action pane loading"
  args={{ entry: CALL, theme: "dark" }}
  play={showsSkeleton("[data-cta-skeleton]")}
/>

<Story name="DM loading" args={{ entry: DM, theme: "dark" }} play={showsPartner} />

<Story
  name="Conversation loading"
  args={{ entry: CONVERSATION, theme: "dark" }}
  play={showsSkeleton('[data-activity-preview-skeleton="pane"]')}
/>

<Story
  name="Feed circle conversation loading"
  args={{ entry: LEGACY, theme: "light" }}
  play={showsSkeleton('[data-activity-preview-skeleton="post"]')}
/>

<Story name="Opens elsewhere" args={{ entry: THEIR_PROMISE, theme: "light" }} play={showsSummary} />

<Story name="Unavailable" args={{ entry: UNAVAILABLE, theme: "dark" }} play={showsUnavailable} />

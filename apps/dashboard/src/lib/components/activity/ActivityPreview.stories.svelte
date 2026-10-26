<script module lang="ts">
  import type { ActivityEntry } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ActivityPreview from "./ActivityPreview.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Activity/Preview",
    component: ActivityPreview,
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
    circle: null,
    title: "Fabia Becaus",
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
  const UNAVAILABLE = previewEntry({ unavailable: true });

  const showsSkeleton =
    (selector: string) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(canvasElement.querySelector(selector)).not.toBeNull();
      await expect(within(canvasElement).queryByText(m.activity_preview_hint())).toBeNull();
    };

  const showsHint = async ({ canvasElement }: PlayContext) => {
    await expect(within(canvasElement).getByText(m.activity_preview_hint())).toBeTruthy();
  };

  const showsUnavailable = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelector("[data-activity-unavailable]")).not.toBeNull();
  };
</script>

{#snippet none()}
  <span hidden></span>
{/snippet}

{#snippet frame(entry: ActivityEntry)}
  <div class="@container/activity flex h-[640px] w-full max-w-[56rem] flex-col bg-background">
    <ActivityPreview
      {entry}
      slots={{ reason: none, agentReason: none, actions: none, leading: none }}
      ondelete={() => undefined}
    />
  </div>
{/snippet}

<Story asChild name="Action pane loading" play={showsSkeleton("[data-cta-skeleton]")}>
  {@render frame(CALL)}
</Story>

<Story asChild name="DM loading" play={showsSkeleton('[data-activity-preview-skeleton="dm"]')}>
  {@render frame(DM)}
</Story>

<Story
  asChild
  name="Conversation loading"
  play={showsSkeleton('[data-activity-preview-skeleton="pane"]')}
>
  {@render frame(CONVERSATION)}
</Story>

<Story asChild name="Opens elsewhere" play={showsHint}> {@render frame(LEGACY)} </Story>

<Story asChild name="Unavailable" play={showsUnavailable}> {@render frame(UNAVAILABLE)} </Story>

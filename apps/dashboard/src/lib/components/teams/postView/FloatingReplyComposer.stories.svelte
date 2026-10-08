<script module lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TypingIndicator, {
    type TypingIndicatorMember,
  } from "$lib/components/TypingIndicator.svelte";
  import ActivityPill from "$lib/components/ui/ActivityPill.svelte";
  import CreateNewPostReplyActions from "./CreateNewPostReplyActions.svelte";
  import FloatingReplyComposer from "./FloatingReplyComposer.svelte";
  import { POST_FLOATING_SURFACE_CLASS } from "./postFloatingSurface";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Floating reply composer",
    component: FloatingReplyComposer,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import { cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  setIsPhoneContext();

  interface Bounds {
    left: number;
    top: number;
    bottom: number;
    width: number;
  }

  interface ComposerStoryOptions {
    bounds: Bounds;
    targetLabel: string;
    targetName?: string;
    hasTarget: boolean;
    targetPending?: boolean;
    targetError?: boolean;
    targetHint?: string;
    placeholder?: string;
    draft?: string;
    editorRows?: number;
    expanded?: boolean;
    maximized?: boolean;
    showNavigation?: boolean;
    unreadCount?: number;
    unreadDirection?: "above" | "below" | null;
    showTyping?: boolean;
    canResolve?: boolean;
  }

  const DESKTOP_BOUNDS: Bounds = { left: 0, top: 0, bottom: 700, width: 1120 };
  const MOBILE_BOUNDS: Bounds = { left: 0, top: 0, bottom: 760, width: 390 };

  const TYPING_MEMBERS: TypingIndicatorMember[] = [
    {
      kind: "member",
      firstName: "Riley",
      fullName: "Riley Chen",
      id: "riley-chen",
      image: undefined,
      imageSrcset: undefined,
      lastName: "Chen",
    },
    {
      kind: "member",
      firstName: "Alex",
      fullName: "Alex Morgan",
      id: "alex-morgan",
      image: undefined,
      imageSrcset: undefined,
      lastName: "Morgan",
    },
    {
      kind: "member",
      firstName: "Jordan",
      fullName: "Jordan Lee",
      id: "jordan-lee",
      image: undefined,
      imageSrcset: undefined,
      lastName: "Lee",
    },
  ];

  const editorPlaceholder = "Leave a reply...";

  const editorClass =
    "rounded-md py-1 px-5 text-sm leading-6 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const navigationButtonClass =
    "pointer-events-auto relative inline-flex size-6 before:absolute before:-inset-2.5 @md:before:hidden @md:size-7 items-center justify-center rounded-full text-muted-foreground transition-colors [@media(hover:hover)]:hover:bg-muted [@media(hover:hover)]:hover:text-foreground active:bg-muted [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";

  const REPLY_ROWS = [
    {
      author: "Riley Chen",
      time: "2 min ago",
      body: "The migration finished cleanly, so I’m checking the last two edge cases before calling it done.",
    },
    {
      author: "Alex Morgan",
      time: "8 min ago",
      body: "I added the screenshots and linked the rollout notes from the earlier thread.",
    },
    {
      author: "Jordan Lee",
      time: "14 min ago",
      body: "The retry path now keeps the draft visible while the server result is pending.",
    },
    {
      author: "Sam Rivera",
      time: "21 min ago",
      body: "This looks ready for a final pass from design and then we can move it into review.",
    },
  ];

  const FINAL_REPLY = {
    author: "Taylor Brooks",
    time: "just now",
    body: "I’ll leave the final context here so it stays visible while the reply composer is open.",
  };

  const noop = () => {};

  let interactiveDraft = $state("");
  let interactiveFocused = $state(false);
  let interactiveActionActive = $state(false);
  let interactiveResolveOnSend = $state(false);
  const interactiveExpanded = $derived(
    interactiveFocused ||
      interactiveDraft.trim().length > 0 ||
      interactiveActionActive ||
      interactiveResolveOnSend,
  );
</script>

{#snippet composer(options: ComposerStoryOptions)}
  <div class="contents [&>main]:contents">
    <Tooltip.Provider>
      <WorkspaceEmojiPickerPlayground>
        <FloatingReplyComposer
          bounds={options.bounds}
          targetLabel={options.targetLabel}
          targetName={options.targetName}
          hasTarget={options.hasTarget}
          targetPending={options.targetPending}
          targetError={options.targetError}
          targetHint={options.targetHint}
          expanded={options.expanded ?? options.draft !== undefined}
          maximized={options.maximized ?? false}
          onClearTarget={noop}
          onNavigateTarget={noop}
        >
          {#snippet navigation()}
            {#if options.showNavigation}
              {@const unreadDirection = options.unreadDirection ?? "below"}
              {@const hasUnread = options.unreadDirection !== null}
              {@const unreadCount = options.unreadCount ?? 3}
              <div
                class={`${POST_FLOATING_SURFACE_CLASS} pointer-events-auto flex max-w-full items-center gap-1 p-1 [&>button]:text-sm @md:[&>button]:text-xs`}
              >
                <button
                  type="button"
                  class={`${navigationButtonClass} hidden @md:inline-flex`}
                  aria-label="Previous thread"
                  title="Previous thread"
                >
                  <ChevronUp class="size-4" />
                </button>
                <button
                  type="button"
                  class={cn(navigationButtonClass, hasUnread ? "hidden @md:inline-flex" : "-m-1 size-10 before:-inset-2 @md:m-0 @md:size-7")}
                  aria-label="Next thread"
                  title="Next thread"
                >
                  <ChevronDown class="size-4" />
                </button>
                {#if hasUnread}
                  <div
                    class="flex items-center [&>button]:h-8 [&>button]:px-3.5 [&>button]:before:-inset-y-2.5 @md:[&>button]:px-2.5 @md:[&>button]:h-7 @md:[&>button]:before:-inset-y-2"
                  >
                    <ActivityPill
                      inline
                      direction={unreadDirection}
                      label={`${unreadCount} unread, jump to first unread reply`}
                      onclick={noop}
                    >
                      {unreadCount}
                      <span class="hidden @md:inline">unread</span>
                    </ActivityPill>
                  </div>
                {/if}
              </div>
            {/if}
          {/snippet}

          {#snippet editor()}
            <textarea
              class={`${editorClass} tiptap w-full resize-none bg-transparent`}
              aria-label="Reply editor"
              value={options.draft ?? ""}
              placeholder={options.placeholder ?? editorPlaceholder}
              rows={options.editorRows ?? (options.draft ? 2 : 1)}
            ></textarea>
          {/snippet}

          {#snippet actions()}
            <CreateNewPostReplyActions
              onSend={noop}
              onAttachFile={noop}
              onInsertEmoji={noop}
              teamId="team-story-design"
              readyToSend={options.draft !== undefined}
              sendsOnEnter={false}
              expanded={options.expanded ?? options.draft !== undefined}
              canResolve={options.canResolve}
            />
          {/snippet}

          {#snippet typing()}
            {#if options.showTyping}
              <TypingIndicator
                members={TYPING_MEMBERS}
                containerClass={`${POST_FLOATING_SURFACE_CLASS} w-fit max-w-full px-3 py-1`}
                class="min-w-0 [&_.typing-item:not(.shimmer)]:shrink-0 [&_.shimmer]:min-w-0 [&_.shimmer]:truncate"
              />
            {/if}
          {/snippet}
        </FloatingReplyComposer>
      </WorkspaceEmojiPickerPlayground>
    </Tooltip.Provider>
  </div>
{/snippet}

{#snippet interactiveComposer()}
  <div class="contents [&>main]:contents">
    <Tooltip.Provider>
      <WorkspaceEmojiPickerPlayground>
        <FloatingReplyComposer
          bounds={MOBILE_BOUNDS}
          targetLabel="Replying to post"
          hasTarget={false}
          expanded={interactiveExpanded}
          onClearTarget={noop}
          onNavigateTarget={noop}
        >
          {#snippet editor()}
            <textarea
              class={`${editorClass} tiptap w-full resize-none bg-transparent`}
              aria-label="Reply editor"
              bind:value={interactiveDraft}
              placeholder={editorPlaceholder}
              rows={interactiveDraft ? 2 : 1}
              onfocus={() => (interactiveFocused = true)}
              onblur={() => (interactiveFocused = false)}
            ></textarea>
          {/snippet}
          {#snippet actions()}
            <CreateNewPostReplyActions
              onSend={noop}
              onAttachFile={noop}
              onInsertEmoji={noop}
              teamId="team-story-design"
              readyToSend={interactiveDraft.trim().length > 0}
              sendsOnEnter={false}
              expanded={interactiveExpanded}
              bind:active={interactiveActionActive}
              bind:resolveOnSend={interactiveResolveOnSend}
              canResolve
            />
          {/snippet}
          {#snippet typing()}
            {null}
          {/snippet}
        </FloatingReplyComposer>
      </WorkspaceEmojiPickerPlayground>
    </Tooltip.Provider>
  </div>
{/snippet}

{#snippet shell(options: ComposerStoryOptions, context: string)}
  <div class="min-h-screen bg-background px-4 pb-40 pt-12 text-foreground">
    <div class="mx-auto max-w-3xl space-y-3 opacity-70">
      <p class="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Post view</p>
      <div class="rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <div class="mb-3 h-3 w-28 rounded-full bg-muted"></div>
        <div class="h-3 w-full rounded-full bg-muted/80"></div>
        <div class="mt-2 h-3 w-4/5 rounded-full bg-muted/60"></div>
      </div>
      <p class="text-center text-xs text-muted-foreground">{context}</p>
    </div>
    {@render composer(options)}
  </div>
{/snippet}

{#snippet fadeReview(options: ComposerStoryOptions)}
  <div
    class="overflow-y-auto bg-background pt-12 text-foreground"
    style:width="{options.bounds.width}px"
    style:height="{options.bounds.bottom}px"
  >
    <div class="mx-auto flex min-h-[1100px] max-w-screen-xl flex-col gap-3 px-2 sm:px-6 lg:px-8">
      <p class="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
        Reply thread
      </p>
      {#each REPLY_ROWS as reply (reply.author)}
        <article class="rounded-xl border border-border/70 bg-card p-4 shadow-sm">
          <div class="flex items-baseline justify-between gap-3">
            <h2 class="truncate text-sm font-semibold">{reply.author}</h2>
            <span class="shrink-0 text-xs text-muted-foreground">{reply.time}</span>
          </div>
          <p class="mt-2 text-sm leading-6 text-muted-foreground">{reply.body}</p>
        </article>
      {/each}
      <div class="mt-auto">
        <article class="rounded-xl border border-border/70 bg-card p-4 shadow-sm">
          <div class="flex items-baseline justify-between gap-3">
            <h2 class="truncate text-sm font-semibold">{FINAL_REPLY.author}</h2>
            <span class="shrink-0 text-xs text-muted-foreground">{FINAL_REPLY.time}</span>
          </div>
          <p class="mt-2 text-sm leading-6 text-muted-foreground">{FINAL_REPLY.body}</p>
        </article>
      </div>
    </div>
    {@render composer(options)}
  </div>
{/snippet}

<Story asChild name="Compact empty">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to post",
      hasTarget: false,
      showNavigation: true,
      unreadCount: 3,
    },
    "Desktop keeps the composer in its two-row layout",
  )}
</Story>

<Story asChild name="Populated draft">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to post",
      hasTarget: false,
      showNavigation: true,
      unreadCount: 3,
      draft:
        "I’ll add the runbook link here and call out the recovery step so the next person can pick this up quickly.",
    },
    "A longer draft expands the editor while keeping the composer anchored",
  )}
</Story>

<Story asChild name="Compact empty (mobile)">
  {@render shell(
    {
      bounds: MOBILE_BOUNDS,
      targetLabel: "Replying to post",
      hasTarget: false,
      expanded: false,
      showNavigation: true,
      unreadCount: 3,
    },
    "The collapsed mobile composer is 8px shorter and hides Send",
  )}
</Story>

<Story asChild name="Interactive focus, draft and swipe dismissal (mobile)">
  <div class="min-h-screen bg-background px-4 pb-40 pt-12 text-foreground">
    <div class="mx-auto max-w-3xl space-y-3 opacity-70">
      <p class="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Post view</p>
      <div class="rounded-xl border border-border/70 bg-card p-5 shadow-sm">
        <div class="mb-3 h-3 w-28 rounded-full bg-muted"></div>
        <div class="h-3 w-full rounded-full bg-muted/80"></div>
        <div class="mt-2 h-3 w-4/5 rounded-full bg-muted/60"></div>
      </div>
      <p class="text-center text-xs text-muted-foreground">
        Focus the empty editor to expand it. Type a draft, then blur to keep the expanded layout.
      </p>
    </div>
    {@render interactiveComposer()}
  </div>
</Story>

<Story asChild name="Compact empty (mobile, all read)">
  {@render shell(
    {
      bounds: MOBILE_BOUNDS,
      targetLabel: "Replying to post",
      hasTarget: false,
      expanded: false,
      showNavigation: true,
      unreadCount: 0,
      unreadDirection: null,
    },
    "Mobile navigation falls back to the next thread when all replies are read",
  )}
</Story>

<Story asChild name="Selected thread (desktop)">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to Bruno’s thread",
      targetName: "Bruno",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
      draft: "The staged rollout is ready for review.",
    },
    "A selected thread with a normal-length member name on desktop",
  )}
</Story>

<Story asChild name="Long thread label and typing (desktop)">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to Alexandria-Cassandra’s thread",
      targetName: "Alexandria-Cassandra",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
      draft: "The staged rollout is ready for review.",
      showTyping: true,
    },
    "Long thread target and typing presence on desktop",
  )}
</Story>

<Story asChild name="Target outside loaded rows">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to thread",
      hasTarget: true,
      targetPending: true,
      showNavigation: true,
      unreadCount: 3,
      draft: "I’m checking the referenced reply before sending this.",
    },
    "A target outside loaded rows uses a neutral thread label",
  )}
</Story>

<Story asChild name="Error target">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Reply target unavailable",
      hasTarget: true,
      targetError: true,
      showNavigation: true,
      unreadCount: 3,
      draft: "This reply can still be sent to the post.",
    },
    "The target could not be loaded, so navigation is disabled",
  )}
</Story>

<Story asChild name="Selected thread (mobile)">
  {@render shell(
    {
      bounds: MOBILE_BOUNDS,
      targetLabel: "Replying to Bruno’s thread",
      targetName: "Bruno",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
      draft: "The mobile reply is ready to send.",
      expanded: true,
    },
    "A draft keeps the mobile composer expanded after blur",
  )}
</Story>

<Story asChild name="Thread left and typing right (mobile)">
  {@render shell(
    {
      bounds: MOBILE_BOUNDS,
      targetLabel: "Replying to Alexandria-Cassandra’s thread",
      targetName: "Alexandria-Cassandra",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 1,
      draft: "The smaller layout keeps the editor and send action easy to reach.",
      showTyping: true,
    },
    "Long thread target and typing presence at 390px wide",
  )}
</Story>

<Story asChild name="Selected thread above keyboard (mobile)">
  {@render shell(
    {
      bounds: { ...MOBILE_BOUNDS, bottom: 460 },
      targetLabel: "Replying to Bruno’s thread",
      targetName: "Bruno",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
      draft: "The mobile reply is ready to send.",
      canResolve: true,
    },
    "Focusing the editor on a touch device removes its viewport gap",
  )}
</Story>

<Story asChild name="Overflowing draft above keyboard (mobile)">
  {@render shell(
    {
      bounds: { ...MOBILE_BOUNDS, bottom: 460 },
      targetLabel: "Replying to Bruno’s thread",
      targetName: "Bruno",
      hasTarget: true,
      showNavigation: true,
      draft: Array.from({ length: 20 }, (_, index) => `Reply context ${index + 1}`).join("\n"),
      editorRows: 20,
      canResolve: true,
    },
    "The draft keeps the same height limit when the keyboard opens",
  )}
</Story>

<Story asChild name="Overflowing draft without keyboard (mobile)">
  {@render shell(
    {
      bounds: MOBILE_BOUNDS,
      targetLabel: "Replying to Bruno’s thread",
      targetName: "Bruno",
      hasTarget: true,
      showNavigation: true,
      draft: Array.from({ length: 20 }, (_, index) => `Reply context ${index + 1}`).join("\n"),
      editorRows: 20,
      canResolve: true,
    },
    "Dismissing the keyboard leaves the draft height unchanged",
  )}
</Story>

<Story asChild name="Overflowing draft in short keyboard viewport (mobile)">
  {@render shell(
    {
      bounds: { left: 0, top: 56, bottom: 268, width: 320 },
      targetLabel: "Replying to Bruno’s thread",
      targetName: "Bruno",
      hasTarget: true,
      showNavigation: true,
      showTyping: true,
      draft: Array.from({ length: 20 }, (_, index) => `Reply context ${index + 1}`).join("\n"),
      editorRows: 20,
      canResolve: true,
    },
    "The draft scrolls within the remaining space below the top bar, keeping its target and actions visible",
  )}
  <div
    class="pointer-events-none fixed left-0 top-0 z-40 flex h-14 w-80 items-center border-b bg-background px-4 text-sm text-muted-foreground"
  >
    Post navigation
  </div>
</Story>

<Story asChild name="Agent thread empty">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to Reintersect’s thread",
      targetName: "Reintersect",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
      placeholder: m.circles_reply_placeholder_agent_thread(),
      targetHint: m.circles_reply_placeholder_agent_thread(),
    },
    "The placeholder says Reintersect reads every reply, with no extra row",
  )}
</Story>

<Story asChild name="Agent thread without a model">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to Maya’s thread",
      targetName: "Maya",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
      placeholder: m.circles_reply_placeholder_agent_thread_no_model(),
      targetHint: m.circles_reply_placeholder_agent_thread_no_model(),
    },
    "Without a connected model the placeholder says a model is needed first",
  )}
</Story>

<Story asChild name="Agent thread with a draft">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to Reintersect’s thread",
      targetName: "Reintersect",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
      placeholder: m.circles_reply_placeholder_agent_thread(),
      targetHint: m.circles_reply_placeholder_agent_thread(),
      draft: "Can you also file the follow-up in Linear?",
    },
    "A typed draft hides the placeholder hint",
  )}
</Story>

<Story asChild name="Agent thread empty (mobile)">
  {@render shell(
    {
      bounds: MOBILE_BOUNDS,
      targetLabel: "Replying to Reintersect’s thread",
      targetName: "Reintersect",
      hasTarget: true,
      expanded: false,
      showNavigation: true,
      unreadCount: 3,
      placeholder: m.circles_reply_placeholder_agent_thread(),
      targetHint: m.circles_reply_placeholder_agent_thread(),
    },
    "The hint fits the compact mobile composer without changing its height",
  )}
</Story>

<Story asChild name="Normal thread empty">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to Bruno’s thread",
      targetName: "Bruno",
      hasTarget: true,
      showNavigation: true,
      unreadCount: 3,
    },
    "A thread that doesn't belong to Reintersect keeps the ordinary placeholder",
  )}
</Story>

<Story asChild name="Agent thread target loading">
  {@render shell(
    {
      bounds: DESKTOP_BOUNDS,
      targetLabel: "Replying to thread",
      hasTarget: true,
      targetPending: true,
      showNavigation: true,
      unreadCount: 3,
    },
    "While the thread loads the ordinary placeholder shows, and the hint follows once it arrives",
  )}
</Story>

<Story asChild name="Bottom fade review (desktop)">
  {@render fadeReview({
    bounds: DESKTOP_BOUNDS,
    targetLabel: "Replying to post",
    hasTarget: false,
    showNavigation: true,
    unreadCount: 29,
    draft: "The composer stays anchored while the final replies continue behind its bottom fade.",
  })}
</Story>

<Story asChild name="Bottom fade review (mobile)">
  {@render fadeReview({
    bounds: MOBILE_BOUNDS,
    targetLabel: "Replying to Bruno’s thread",
    targetName: "Bruno",
    hasTarget: true,
    showNavigation: true,
    unreadCount: 3,
    showTyping: true,
    draft: "The mobile composer keeps the reply context visible above the editor.",
  })}
</Story>

<Story asChild name="Overflowing draft (desktop)">
  {@render shell({
    bounds: DESKTOP_BOUNDS,
    targetLabel: "Replying to post",
    hasTarget: false,
    draft: Array.from({ length: 30 }, (_, index) => `Reply context ${index + 1}`).join("\n"),
    editorRows: 30,
  }, "Expand the overflowing draft to write in a larger space")}
</Story>

<Story asChild name="Expanded writing space (desktop)">
  {@render shell({
    bounds: DESKTOP_BOUNDS,
    targetLabel: "Replying to post",
    hasTarget: false,
    maximized: true,
    draft: Array.from({ length: 30 }, (_, index) => `Reply context ${index + 1}`).join("\n"),
    editorRows: 30,
  }, "Collapse with the control, Escape, or by clicking the conversation")}
</Story>

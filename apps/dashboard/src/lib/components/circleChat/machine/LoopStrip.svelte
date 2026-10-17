<script module lang="ts">
  import { SvelteSet } from "svelte/reactivity";

  const hiddenCircles = new SvelteSet<string>();

  const KEEPS_FILTER =
    '[data-loop-strip], [data-chat-row], [role="menu"], [role="dialog"], [role="listbox"]';
</script>

<script lang="ts">
  import type { LoopStripKind } from "$lib/components/circleChat/types";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { teamMemberReadState } from "@reintersect/zero/helpers";
  import { Array, Option } from "effect";
  import { on } from "svelte/events";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade, slide } from "svelte/transition";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { loopStripCounts, loopStripKinds } from "$lib/components/circleChat/cardRows";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import LoopStripChip from "$lib/components/circleChat/primitives/LoopStripChip.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { focusesExactly, loopStripSince } from "./machineRows";

  interface Props {
    teamId: string;
    class?: string;
  }

  const { teamId, class: className }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();

  const membership = useZeroQuery(() => queries.circleChat.membership({ teamId }));

  let since = $state<number | null>();

  const after = $derived(since ?? null);
  const catchUp = useZeroQuery(() =>
    after === null ? undefined : queries.circleChat.catchUp({ teamId, since: after }),
  );

  const counts = $derived(
    after === null
      ? null
      : loopStripCounts({ rows: catchUp.current ?? [], since: after, viewerId: auth.memberId }),
  );
  const kinds = $derived(counts === null ? [] : loopStripKinds(counts));
  const visible = $derived(kinds.length > 0 && !hiddenCircles.has(teamId));
  const motionMs = $derived(prefersReducedMotion.current ? 0 : 160);

  $effect(() => {
    if (since !== undefined || !membership.complete) return;

    since = Option.getOrNull(
      loopStripSince(
        membership.current === undefined
          ? null
          : teamMemberReadState(membership.current).chatReadEntryId,
      ),
    );
  });

  const pressed = (kind: LoopStripKind) =>
    counts !== null &&
    focusesExactly(interaction.focusedConversationIds, counts.conversationIds[kind]);

  const toggle = (kind: LoopStripKind) => {
    if (counts === null) return;
    if (pressed(kind)) {
      interaction.clearFocus();
      return;
    }

    interaction.focus(counts.conversationIds[kind], "loop_strip");
  };

  const filtering = $derived(Array.some(kinds, pressed));

  $effect(() => {
    if (!filtering) return;

    return on(
      window,
      "pointerdown",
      (event) => {
        if (event.target instanceof Element && event.target.closest(KEEPS_FILTER)) return;

        interaction.clearFocus();
      },
      { capture: true, passive: true },
    );
  });

  const hide = () => {
    if (Array.some(kinds, pressed)) interaction.clearFocus();

    hiddenCircles.add(teamId);
  };
</script>

{#if visible && counts}
  <div class={cn("relative shrink-0", className)} data-loop-strip="">
    <div class="@container/loop-strip" transition:slide={{ duration: motionMs }}>
      <div
        class="mx-auto flex w-full max-w-3xl items-center gap-1 px-3 pb-1 pt-2"
        role="toolbar"
        aria-label={m.circle_chat_machine_loop_label()}
      >
        <span
          class="shrink-0 px-1 text-xs text-muted-foreground [@container_loop-strip_(max-width:30rem)]:sr-only"
        >
          {m.circle_chat_machine_loop_since()}
        </span>

        <div
          class="-my-0.5 flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {#each kinds as kind (kind)}
            <LoopStripChip
              {kind}
              count={counts.counts[kind]}
              pressed={pressed(kind)}
              onclick={() => toggle(kind)}
            />
          {/each}
        </div>

        <Button
          variant="ghost"
          size="icon"
          class="size-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
          aria-label={m.circle_chat_machine_loop_hide()}
          onclick={hide}
        >
          <X class="size-3.5" />
        </Button>
      </div>
    </div>

    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 top-full z-10 h-10 bg-gradient-to-b from-[var(--thread-surface,hsl(var(--background)))] to-transparent"
      transition:fade={{ duration: motionMs }}
      data-loop-strip-fade=""
    ></div>
  </div>
{/if}

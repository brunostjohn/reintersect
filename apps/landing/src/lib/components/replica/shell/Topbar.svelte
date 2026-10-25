<script module lang="ts">
  const MEMBER_STACK_MAX = 3;
</script>

<script lang="ts">
  import type { ShellDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import {
    CHROME,
    thisWeekLabel,
    waitingOnYouCountLabel,
  } from "$lib/components/replica/base/chrome";
  import FaceStack from "$lib/components/replica/base/FaceStack.svelte";
  import { circleById } from "$lib/story/fixtures";
  import { CIRCLE_MEMBERS, thingsThisWeek, waitingOnYouCount } from "./shell";

  interface Props {
    shell: ShellDisplay;
    placement: "page" | "phone";
  }

  const { shell, placement }: Props = $props();

  const circle = $derived(circleById(shell.circle));
  const sectionLabel = $derived(shell.lens === "board" ? CHROME.lens.conversations : null);
  const thisWeek = $derived(thingsThisWeek(shell));
  const waiting = $derived(waitingOnYouCount(shell));
  const phone = $derived(placement === "phone");
  const ghostClass = $derived(
    phone
      ? "inline-flex size-11 shrink-0 items-center justify-center rounded-md p-0 text-muted-foreground"
      : "inline-flex size-8 shrink-0 items-center justify-center rounded-md p-0 text-muted-foreground",
  );
</script>

{#snippet identity()}
  <div class="flex min-h-8 min-w-0 items-center gap-x-2" data-circle-identity="">
    <span class="flex h-7 w-auto shrink-0 items-center justify-center" aria-hidden="true">
      <span class="text-[18px] leading-none">{circle.emoji}</span>
    </span>
    {#if sectionLabel}
      <div class="flex min-w-0 items-center gap-2">
        <p
          class="min-w-0 truncate text-[15px] font-semibold leading-7 tracking-[-0.02em] text-foreground"
        >
          {circle.name}
        </p>
        <Icon id="chevron-right" size={16} class="shrink-0 translate-y-px text-muted-foreground" />
        <span class="shrink-0 text-[15px] font-normal leading-none text-muted-foreground">
          {sectionLabel}
        </span>
      </div>
    {:else}
      <p
        class="min-w-0 truncate text-[15px] font-semibold leading-7 tracking-[-0.02em] text-foreground"
      >
        {circle.name}
      </p>
    {/if}
  </div>
{/snippet}

{#snippet actions()}
  {#if !phone}
    <span
      class="flex h-8 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium tabular-nums text-muted-foreground"
    >
      <Icon id="bookmark" size={16} class="shrink-0" />
    </span>
    <span class={ghostClass}><Icon id="phone" size={15} /></span>
    <span class={ghostClass}><Icon id="bell" size={15} /></span>
  {/if}
  <span
    class={[
      "flex shrink-0 items-center justify-center rounded-md text-muted-foreground",
      phone ? "size-9" : "size-8",
    ]}
  >
    <Icon id="info" size={16} class="shrink-0" />
  </span>
  <span class={ghostClass}><Icon id="ellipsis" size={16} /></span>
{/snippet}

{#if phone}
  <div class="flex min-w-0 flex-1 items-center gap-1" data-circle-topbar="phone">
    <div class="min-w-0 flex-1">{@render identity()}</div>
    {@render actions()}
  </div>
{:else}
  <header
    class="@container/circle-topbar relative z-20 flex h-12 shrink-0 items-center gap-3 border-b border-border/70 bg-background px-3"
    data-circle-topbar="page"
  >
    <div class="flex min-w-0 flex-1 items-center gap-3">
      {@render identity()}
      {#if thisWeek > 0 || waiting > 0}
        <span
          class="hidden h-4 w-px shrink-0 bg-border @2xl/circle-topbar:block"
          aria-hidden="true"
        ></span>
        <p
          class="hidden min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground @2xl/circle-topbar:flex"
        >
          {#if thisWeek > 0}
            <span class="min-w-0 truncate">{thisWeekLabel(thisWeek)}</span>
          {/if}
          {#if thisWeek > 0 && waiting > 0}
            <span aria-hidden="true">·</span>
          {/if}
          {#if waiting > 0}
            <span class="shrink-0 rounded-sm font-medium text-foreground/80">
              {waitingOnYouCountLabel(waiting)}
            </span>
          {/if}
        </p>
      {/if}
    </div>

    <div class="flex shrink-0 items-center gap-1">
      <span
        class="hidden h-8 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium tabular-nums text-muted-foreground @lg/circle-topbar:flex"
      >
        <FaceStack people={CIRCLE_MEMBERS.slice(0, MEMBER_STACK_MAX)} size="sm" />
        <span aria-hidden="true">{CIRCLE_MEMBERS.length}</span>
      </span>
      {@render actions()}
    </div>
  </header>
{/if}

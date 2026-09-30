<script lang="ts">
  import type { ViewerCallMember } from "./viewerCallWire";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { quintOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";

  const ENTER_MS = 220;
  const EXIT_MS = 150;
  const RISE_PX = 8;
  const START_SCALE = 0.97;

  interface Props {
    href: string;
    circle: ViewerCallMember["circle"];
    workspace: ViewerCallMember["workspace"];
    note: string;
    action: string;
    dismissed: boolean;
    onDismiss: () => void;
  }

  const { href, circle, workspace, note, action, dismissed, onDismiss }: Props = $props();

  const emoji = $derived(circle.emoji.trim());
  const workspaceLabel = $derived(
    workspace === null ? null : m.calls_recap_share_member_workspace({ workspace: workspace.name }),
  );
  const noteFits = $derived(workspaceLabel === null ? "@[30rem]:inline" : "@[38rem]:inline");

  interface PillMotionOptions {
    readonly duration: number;
  }

  const pillMotion = (_node: Element, { duration }: PillMotionOptions) => ({
    duration,
    easing: quintOut,
    css: prefersReducedMotion.current
      ? (t: number) => `opacity: ${t}`
      : (t: number, u: number) =>
          `opacity: ${t}; transform: translateY(${u * RISE_PX}px) scale(${1 - u * (1 - START_SCALE)})`,
  });
</script>

{#snippet separator(shown: string)}
  <span class={["hidden shrink-0 text-muted-foreground/60", shown]} aria-hidden="true">·</span>
{/snippet}

<div
  data-member-pill
  class="member-pill-dock pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center @container"
>
  {#if !dismissed}
    <div
      class="member-pill pointer-events-auto flex h-10 min-w-0 max-w-full items-center rounded-full border border-muted-foreground/25 bg-background text-[13px] leading-none text-muted-foreground transition-[border-color,transform] duration-150 ease-out has-[a:active]:scale-[0.98] has-[a:hover]:border-muted-foreground/40 motion-reduce:transition-none"
      in:pillMotion|global={{ duration: ENTER_MS }}
      out:pillMotion={{ duration: EXIT_MS }}
    >
      <a
        {href}
        class="group flex h-full min-w-0 items-center gap-1.5 rounded-full pl-4 pr-2 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {#if workspaceLabel}
          <span class="hidden max-w-[8rem] truncate @[22rem]:inline">{workspaceLabel}</span>
          {@render separator("@[22rem]:inline")}
        {/if}
        {#if emoji !== ""}
          <span class="shrink-0 text-sm leading-none" aria-hidden="true">{emoji}</span>
        {/if}
        <span class="max-w-[14rem] truncate font-medium text-foreground">{circle.name}</span>
        {@render separator(noteFits)}
        <span class={["hidden shrink-0", noteFits]}>{note}</span>
        <span class="ml-2 flex shrink-0 items-center gap-1 font-medium text-foreground">
          {#if workspaceLabel}
            {m.calls_recap_share_member_open()}
          {:else}
            <span class="@xs:hidden">{m.calls_recap_share_member_open()}</span>
            <span class="hidden @xs:inline">{action}</span>
          {/if}
          <ArrowUpRight
            aria-hidden="true"
            class="size-3.5 text-muted-foreground transition-[transform,color] duration-150 ease-out group-hover:-translate-y-px group-hover:translate-x-px group-hover:text-foreground motion-reduce:transition-none"
          />
        </span>
      </a>
      <button
        type="button"
        aria-label={m.calls_recap_share_member_dismiss()}
        class="relative mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors duration-150 after:absolute after:-inset-1 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={onDismiss}
      >
        <X aria-hidden="true" class="size-3.5" />
      </button>
    </div>
  {/if}
</div>

<style>
  :global(:root:has([data-member-pill])) {
    --member-pill-offset: max(1rem, calc(env(safe-area-inset-bottom, 0px) + 0.5rem));
    --member-pill-clearance: calc(var(--member-pill-offset) + 3.25rem);
  }

  .member-pill-dock {
    padding: 0 1rem var(--member-pill-offset);
  }

  .member-pill {
    transform-origin: 50% 100%;
  }
</style>

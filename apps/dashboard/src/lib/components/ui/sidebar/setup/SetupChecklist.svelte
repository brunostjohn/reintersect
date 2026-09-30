<script lang="ts">
  import type { TransitionConfig } from "svelte/transition";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn, Sidebar } from "@reintersect/ui";
  import { mode } from "mode-watcher";
  import { watch } from "runed";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { textWash, useSetupChecklist, workspacePalette } from "$lib/components/setup";
  import { ROW_MOTION_MS } from "$lib/dnd/rowMotion";
  import { testIdProps } from "$lib/utils";
  import SetupChecklistItem from "./SetupChecklistItem.svelte";

  const SIDEBAR_ROW_LIMIT = 3;

  const checklist = useSetupChecklist();
  const auth = useAuthContext();
  const sidebar = Sidebar.useSidebar();

  const onHome = $derived(page.url.pathname === "/");
  const label = $derived(m.sidebar_setup_title({ workspaceName: checklist.workspaceName }));
  const nextItems = $derived(checklist.openItems.slice(0, SIDEBAR_ROW_LIMIT));
  const hiddenCount = $derived(checklist.openItems.length - nextItems.length);
  const palette = $derived(workspacePalette(auth.orgId));
  const wash = $derived(textWash(palette, mode.current === "light" ? "light" : "dark"));
  const washStyle = $derived(
    [
      `--wash-1:${wash.base[0]}`,
      `--wash-2:${wash.base[1]}`,
      `--wash-3:${wash.base[2]}`,
      `--wash-4:${wash.base[3]}`,
      `--wash-orbit-1:${wash.orbit[0]}`,
      `--wash-orbit-2:${wash.orbit[1]}`,
    ].join(";"),
  );

  let shownCaptured = $state(false);

  watch(
    () => checklist.visible && !onHome,
    (shown) => {
      if (!shown || shownCaptured) return;

      shownCaptured = true;
      analytics.capture("setup_checklist_shown", {
        checklist_surface: "sidebar",
        open_items: checklist.openItems.length,
      });
    },
  );

  watch(
    () => (checklist.ready ? checklist.openItems.length : null),
    (open, previous) => {
      if (open === 0 && (previous ?? 0) > 0 && !onHome) {
        analytics.capture("setup_checklist_completed", { checklist_surface: "sidebar" });
      }
    },
  );

  const closeMobileSidebar = () => {
    if (sidebar.isMobile) sidebar.setOpenMobile(false);
  };

  const groupReveal = (node: HTMLElement): TransitionConfig => {
    const height = node.offsetHeight;

    return {
      duration: prefersReducedMotion.current ? 0 : ROW_MOTION_MS,
      easing: cubicOut,
      css: (t) => `height: ${t * height}px; opacity: ${t}; overflow: hidden;`,
    };
  };
</script>

{#if checklist.visible && !onHome}
  <div class="shrink-0 border-t border-border/70" transition:groupReveal>
    <Sidebar.Group class="gap-1 max-h-[40dvh]" {...testIdProps("setupChecklist")}>
      <Sidebar.GroupLabel class="pr-8 text-sm font-medium text-sidebar-foreground">
        <span class="setup-label truncate" style={washStyle} data-wash-text={label}>
          {label}<span class="setup-wash" data-wash-text={label} aria-hidden="true"></span>
        </span>
      </Sidebar.GroupLabel>
      <Sidebar.GroupAction
        class="text-muted-foreground [&>svg]:size-3.5"
        aria-label={m.sidebar_setup_hide()}
        onclick={() => checklist.dismiss()}
      >
        <X />
      </Sidebar.GroupAction>

      <div class="flex shrink-0 items-center gap-3 px-2 pb-1">
        <div
          class="flex flex-1 gap-0.5"
          role="progressbar"
          aria-label={m.common_a11y_setup_progress()}
          aria-valuemin={0}
          aria-valuemax={checklist.total}
          aria-valuenow={checklist.doneCount}
        >
          {#each checklist.items as item, index (item.id)}
            <div
              class={cn(
                "h-0.5 flex-1 rounded-full transition-colors duration-300 ease-out motion-reduce:transition-none",
                index < checklist.doneCount ? "bg-foreground/70" : "bg-muted-foreground/25",
              )}
            ></div>
          {/each}
        </div>
        <span class="shrink-0 text-xs tabular-nums text-muted-foreground">
          {m.sidebar_setup_progress_count({
            doneCount: checklist.doneCount,
            total: checklist.total,
          })}
        </span>
      </div>

      <Sidebar.GroupContent class="min-h-0 overflow-y-auto">
        <Sidebar.Menu>
          {#each nextItems as item (item.id)}
            <SetupChecklistItem
              {item}
              onSelect={(selected) => checklist.select(selected)}
              onSkip={(id) => checklist.skip(id)}
            />
          {/each}
        </Sidebar.Menu>
        {#each checklist.notes as note (note.id)}
          <p class="px-2 pt-1 text-xs text-muted-foreground">{note.note}</p>
        {/each}
        {#if hiddenCount > 0}
          <a
            href="/"
            class="mt-1 flex h-7 items-center gap-1 px-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
            onclick={closeMobileSidebar}
          >
            {m.sidebar_setup_see_all_steps()}
            <ArrowRight class="size-3.5" aria-hidden="true" />
          </a>
        {/if}
      </Sidebar.GroupContent>
    </Sidebar.Group>
  </div>
{/if}

<style>
  .setup-label {
    position: relative;
    isolation: isolate;
    color: transparent;
  }

  .setup-wash {
    position: absolute;
    inset: 0;
  }

  .setup-label::before,
  .setup-label::after,
  .setup-wash::before {
    content: attr(data-wash-text) / "";
    position: absolute;
    inset: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: transparent;
    background-image:
      radial-gradient(
        90px 44px at var(--wash-x1) var(--wash-y1),
        var(--wash-orbit-1) 0%,
        transparent 100%
      ),
      radial-gradient(
        90px 44px at var(--wash-x2) var(--wash-y2),
        var(--wash-orbit-2) 0%,
        transparent 100%
      ),
      linear-gradient(100deg, var(--wash-1), var(--wash-2), var(--wash-3), var(--wash-4));
    -webkit-background-clip: text;
    background-clip: text;
    mix-blend-mode: plus-lighter;
    pointer-events: none;
    animation-duration: 18s;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
    animation-direction: alternate;
  }

  .setup-label::before {
    --wash-x1: 10%;
    --wash-y1: 20%;
    --wash-x2: 90%;
    --wash-y2: 80%;
    animation-name: setup-wash-start;
  }

  .setup-label::after {
    --wash-x1: 65%;
    --wash-y1: 90%;
    --wash-x2: 30%;
    --wash-y2: 10%;
    opacity: 0;
    animation-name: setup-wash-middle;
  }

  .setup-wash::before {
    --wash-x1: 95%;
    --wash-y1: 45%;
    --wash-x2: 5%;
    --wash-y2: 55%;
    opacity: 0;
    animation-name: setup-wash-end;
  }

  @keyframes setup-wash-start {
    0% {
      opacity: 1;
    }

    50%,
    100% {
      opacity: 0;
    }
  }

  @keyframes setup-wash-middle {
    0%,
    100% {
      opacity: 0;
    }

    50% {
      opacity: 1;
    }
  }

  @keyframes setup-wash-end {
    0%,
    50% {
      opacity: 0;
    }

    100% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .setup-label::before {
      animation: none;
    }

    .setup-label::after,
    .setup-wash {
      display: none;
    }
  }
</style>

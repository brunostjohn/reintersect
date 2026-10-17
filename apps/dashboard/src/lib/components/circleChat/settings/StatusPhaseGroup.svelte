<script lang="ts">
  import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
  import type { Attachment } from "svelte/attachments";
  import type { CircleStatusSource, NewCircleStatus } from "./statusSet";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { prefersReducedMotion } from "svelte/motion";
  import { slide } from "svelte/transition";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import CircleStatusRow from "./CircleStatusRow.svelte";
  import NewStatusEditor from "./NewStatusEditor.svelte";

  interface Props {
    phase: ConversationPhase;
    statuses: ReadonlyArray<CircleStatusSource>;
    canRemove: boolean;
    canCreate: boolean;
    takenLabels: ReadonlyArray<string>;
    onrename: (status: CircleStatusSource, label: string) => void;
    onicon: (status: CircleStatusSource, icon: CircleStatusIcon | null) => void;
    onremove: (status: CircleStatusSource) => void;
    oncreate: (status: NewCircleStatus) => void;
  }

  const {
    phase,
    statuses,
    canRemove,
    canCreate,
    takenLabels,
    onrename,
    onicon,
    onremove,
    oncreate,
  }: Props = $props();

  const SETTLE_MS = 180;
  const SETTLE_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

  let creating = $state(false);
  let settling = $state(false);
  let body = $state<HTMLDivElement | null>(null);

  const label = $derived(phaseLabel(phase));
  const motion = $derived({ duration: prefersReducedMotion.current || settling ? 0 : SETTLE_MS });
  const editorFocus = { returns: false };
  const settle = { animation: null as Animation | null };

  const settleHeight = (change: () => void) => {
    const node = body;

    if (!node || prefersReducedMotion.current) {
      change();
      return;
    }

    const from = node.getBoundingClientRect().height;

    settle.animation?.cancel();
    settling = true;
    change();

    requestAnimationFrame(() => {
      const to = node.getBoundingClientRect().height;

      if (Math.abs(to - from) < 1) {
        settling = false;
        return;
      }

      const animation = node.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: SETTLE_MS,
        easing: SETTLE_EASE,
      });

      settle.animation = animation;
      animation.onfinish = () => {
        if (settle.animation !== animation) return;

        settle.animation = null;
        settling = false;
      };
    });
  };

  const openEditor = () =>
    settleHeight(() => {
      editorFocus.returns = false;
      creating = true;
    });

  const closeEditor = () =>
    settleHeight(() => {
      editorFocus.returns = true;
      creating = false;
    });

  const create = (status: NewCircleStatus) =>
    settleHeight(() => {
      oncreate(status);
      editorFocus.returns = true;
      creating = false;
    });

  const focusOnReturn: Attachment<HTMLButtonElement> = (node) => {
    if (editorFocus.returns) node.focus({ preventScroll: true });
  };
</script>

<div class="px-4 py-3.5 sm:px-5" data-status-phase={phase}>
  <div class="flex items-center gap-3">
    <span class="flex size-9 shrink-0 items-center justify-center" aria-hidden="true">
      <PhaseGlyph {phase} class="size-5" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="text-sm font-medium">{label}</p>
      <p class="mt-px text-[13px] text-muted-foreground">
        {m.circle_chat_settings_phase_description({ phase })}
      </p>
    </div>
  </div>

  {#if statuses.length > 0 || canCreate}
    <div
      bind:this={body}
      class={cn("flex flex-col gap-0.5 pl-12 pt-2", settling && "overflow-clip")}
    >
      {#if statuses.length > 0}
        <ul
          class="flex flex-col gap-0.5"
          aria-label={m.circle_chat_settings_phase_statuses({ phase: label })}
          transition:slide={motion}
        >
          {#each statuses as status (status.id)}
            <li transition:slide={motion}>
              <CircleStatusRow
                {status}
                {canRemove}
                onrename={(next) => onrename(status, next)}
                onicon={(icon) => onicon(status, icon)}
                onremove={() => onremove(status)}
              />
            </li>
          {/each}
        </ul>
      {/if}

      {#if canCreate && creating}
        <NewStatusEditor {phase} {takenLabels} oncreate={create} oncancel={closeEditor} />
      {:else if canCreate}
        <button
          {@attach focusOnReturn}
          type="button"
          aria-label={m.circle_chat_settings_status_new_in({ phase: label })}
          class="flex h-9 w-full items-center gap-2 rounded-md pr-2 text-left text-[13px] text-muted-foreground outline-none transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          onclick={openEditor}
          data-new-status={phase}
        >
          <span class="flex size-7 shrink-0 items-center justify-center" aria-hidden="true">
            <Plus class="size-3.5" />
          </span>
          <span class="pl-[9px]">{m.circle_chat_settings_status_new()}</span>
        </button>
      {/if}
    </div>
  {/if}
</div>

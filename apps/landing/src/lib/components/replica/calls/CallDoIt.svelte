<script module lang="ts">
  type DoItVariant = "echo" | "inline";

  const SPIN_MS = 800;

  const BUTTON: Record<DoItVariant, string> = {
    echo: "flex min-h-8 w-full items-center justify-center gap-1.5 whitespace-nowrap px-3 text-[13px] text-primary @xl:min-h-7 @xl:w-auto",
    inline:
      "relative flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2 text-xs font-medium text-foreground",
  };

  const STATUS: Record<DoItVariant, string> = {
    echo: "flex min-h-8 w-full min-w-0 items-center justify-center gap-1.5 px-3 text-[13px] text-muted-foreground @xl:min-h-7 @xl:w-auto",
    inline: "flex min-w-0 items-start gap-1.5 text-xs leading-4 text-muted-foreground",
  };

  const ICON: Record<DoItVariant, string> = {
    echo: "flex shrink-0 items-center",
    inline: "flex h-[1lh] shrink-0 items-center",
  };

  const LABEL: Record<DoItVariant, string> = {
    echo: "truncate",
    inline: "min-w-0 [overflow-wrap:anywhere] [text-wrap:pretty]",
  };
</script>

<script lang="ts">
  import type { CallDoItDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import { EASE_OUT, segment } from "$lib/components/replica/base/motion";
  import { PEOPLE } from "$lib/story/fixtures";
  import { CALL_COPY } from "./strings";

  interface Props {
    display: CallDoItDisplay | null;
    variant: DoItVariant;
  }

  const { display, variant }: Props = $props();

  const started = $derived(display?.started ?? 0);
  const leaving = $derived(EASE_OUT(segment(started, [0, 0.5])));
  const arriving = $derived(EASE_OUT(segment(started, [0.5, 1])));
  const spin = $derived(display ? `rotate(${(display.spinMs / SPIN_MS) * 360}deg)` : undefined);
</script>

{#if started < 0.5 || !display}
  <span class={BUTTON[variant]} style:opacity={leaving > 0 ? 1 - leaving : undefined}>
    {CALL_COPY.doIt}
  </span>
{:else}
  <span class={STATUS[variant]} style:opacity={arriving < 1 ? arriving : undefined}>
    <span class={ICON[variant]}>
      <span class="inline-flex size-3.5 shrink-0" style:transform={spin}>
        <Icon id="loader-circle" size={14} class="size-3.5" />
      </span>
    </span>
    <span class={LABEL[variant]}>{CALL_COPY.onIt(PEOPLE[display.startedBy].firstName)}</span>
  </span>
{/if}

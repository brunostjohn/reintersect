<script module lang="ts">
  const BEAM_HUE_RANGE_DEGREES = 70;
  const BEAM_STRENGTH = 0.85;
</script>

<script lang="ts">
  import type { RunDisplay } from "$lib/components/replica/types";
  import type { StoryRun } from "$lib/story/types";
  import BlobatarAvatar, { blobatarHue } from "@reintersect/ui/components/BlobatarAvatar";
  import BorderBeam from "@reintersect/ui/components/BorderBeam";
  import Icon from "$lib/components/Icon.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import { CHROME } from "$lib/components/replica/base/chrome";
  import { clamp01 } from "$lib/components/replica/base/motion";
  import Shimmer from "$lib/components/replica/base/Shimmer.svelte";
  import ProviderMark from "$lib/components/replica/machine/ProviderMark.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import { PEOPLE } from "$lib/story/fixtures";

  interface Props {
    run: Pick<StoryRun, "id" | "startedBy" | "settings" | "stateLines">;
    display: RunDisplay;
    elapsedMs: number;
    class?: string;
  }

  const { run, display, elapsedMs, class: className }: Props = $props();

  const owner = $derived(PEOPLE[run.startedBy]);
  const active = $derived(display.status !== "done");
  const line = $derived(run.stateLines[display.status]);
  const beam = $derived(clamp01(display.beam));
</script>

<div class={["@container relative block w-full min-w-0", className]} data-demo={TARGETS.runCard}>
  <BorderBeam
    size="pulse-outside"
    colorVariant="ocean"
    theme="dark"
    active={beam > 0}
    anchorHue={blobatarHue(run.id)}
    hueRange={BEAM_HUE_RANGE_DEGREES}
    strength={BEAM_STRENGTH * beam}
    class="[--beam-bloom-blur:12px] [--beam-core-blur:3px]"
  >
    <div
      class="relative flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2"
    >
      <span class="flex min-w-0 flex-1 items-center gap-2 rounded-md">
        <BlobatarAvatar id={run.id} class="size-7 shrink-0" />

        <ProviderMark
          harness={run.settings.harness}
          class="hidden size-3.5 shrink-0 text-muted-foreground @sm:inline"
        />

        <span
          class={[
          "mr-auto flex min-h-6 w-full min-w-0 flex-1 items-center gap-1.5 rounded-md bg-muted-foreground/[0.08] px-2 py-0.5 text-[13px] leading-5 backdrop-blur-lg backdrop-saturate-150",
          active ? "text-muted-foreground" : "text-foreground",
        ]}
        >
          <span class="min-w-0 flex-1 truncate">
            {#if active}
              <Shimmer text={line} {elapsedMs} />
            {:else}
              {line}
            {/if}
          </span>

          {#if active && display.elapsed !== ""}
            <span class="shrink-0 tabular-nums text-muted-foreground">{display.elapsed}</span>
          {/if}

          {#if !active}
            <Icon id="circle-check-big" size={14} class="size-3.5 shrink-0 text-brand-300" />
          {/if}
        </span>

        <Avatar person={owner} size={16} />

        <span
          class="hidden shrink-0 text-[13px] leading-5 text-muted-foreground [text-box:trim-both_cap_alphabetic] @md:inline"
          >{owner.name}</span
        >

        <span
          class="shrink-0 whitespace-nowrap text-[0.65rem] leading-none tabular-nums text-muted-foreground [text-box:trim-both_cap_alphabetic] sm:text-xs"
          >{display.age ?? CHROME.justNow}</span
        >
      </span>

      <span
        class="relative z-10 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground"
      >
        <Icon id="ellipsis" size={16} class="size-4" />
      </span>
    </div>
  </BorderBeam>
</div>

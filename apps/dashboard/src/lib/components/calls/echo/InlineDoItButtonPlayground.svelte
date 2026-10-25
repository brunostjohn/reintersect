<script lang="ts">
  // i18n-ignore-file: story next step and memo item text is sample user content.
  import type { DoItStart } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { RECAP_META, RECAP_ROW } from "@reintersect/recap-svelte";
  import { cn } from "@reintersect/ui";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import InlineDoItButton from "./InlineDoItButton.svelte";

  type InlineDoItStory = "start" | "pending" | "fail" | "taken" | "blocked";

  type InlineDoItSurface = "recap" | "memo";

  interface Props {
    outcome?: InlineDoItStory;
    surface?: InlineDoItSurface;
  }

  const { outcome = "start", surface = "recap" }: Props = $props();

  const STEP_TEXT = "Send Acme the revised quote with the annual option";

  const MEMO_ITEM_TEXT = "Book the venue for the offsite";

  const onstart = (): Promise<DoItStart> => {
    if (outcome === "pending") return new Promise(() => undefined);
    if (outcome === "fail") return Promise.resolve("failed");
    if (outcome === "taken") return Promise.resolve("taken");

    return Promise.resolve("started");
  };
</script>

<CallStoryFrame class="p-6">
  <ul class="mx-auto flex w-full max-w-[46rem] flex-col">
    {#if surface === "recap"}
      <li class={cn(RECAP_ROW, "flex flex-col gap-1 text-sm leading-6")}>
        <p>{STEP_TEXT}</p>
        <div class="mt-1 flex min-h-6 items-center">
          <InlineDoItButton blocked={outcome === "blocked"} {onstart} />
        </div>
      </li>
    {:else}
      <li class={cn(RECAP_ROW, "flex flex-col gap-0.5 text-[13px] leading-5")}>
        <p>{MEMO_ITEM_TEXT}</p>
        <div class={cn(RECAP_META, "text-xs leading-6")}>
          <span>{m.voice_memos_kind_action()}</span>
          <span aria-hidden="true">·</span>
          <span>Fabia Rossi</span>
          <span class="ml-1 inline-flex">
            <InlineDoItButton blocked={outcome === "blocked"} {onstart} />
          </span>
        </div>
      </li>
    {/if}
  </ul>
</CallStoryFrame>

<script lang="ts">
  import type { TimeFormat } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { timeLabel } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Option } from "effect";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { relativeNow } from "./clock.ts";

  interface Props {
    datetime: string;
    format?: TimeFormat;
  }

  const { datetime, format = "datetime" }: Props = $props();

  const hydration = useContentHydration();
  const interactive = useRichContentInteractive();

  const live = $derived(format === "relative" && hydration.current && interactive.current);
  const time = $derived(
    Option.getOrUndefined(
      timeLabel({
        datetime,
        format,
        now: live ? relativeNow() : Date.now(),
        hydrated: hydration.current,
      }),
    ),
  );
</script>

{#if time}
  <time
    data-type="uiTime"
    data-block-atom
    {datetime}
    title={time.title}
    class="whitespace-nowrap tabular-nums [[data-block-atom]+&]:ms-1"
    >{time.label}</time
  >
{/if}

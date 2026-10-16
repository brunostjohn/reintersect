<script lang="ts">
  import { formatBlockDuration } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { isoDuration } from "./iso.ts";

  interface Props {
    ms: number;
  }

  const { ms }: Props = $props();

  const hydration = useContentHydration();

  const label = $derived(formatBlockDuration({ ms, hydrated: hydration.current }).text);
</script>

<time
  data-type="uiDuration"
  data-block-atom
  datetime={isoDuration(ms)}
  class="whitespace-nowrap tabular-nums [[data-block-atom]+&]:ms-1"
  >{label}</time
>

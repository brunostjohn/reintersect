<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { optionOrAlt } from "$lib/hooks/isMac.svelte";

  interface Props {
    suffix?: string;
  }

  const { suffix = m.circles_hold_to_skip_suffix() }: Props = $props();
</script>

<p class="flex items-center gap-1 text-xs text-white/60">
  {m.circles_hold_to_skip_prefix()}
  <kbd
    class="inline-flex items-center rounded border border-white/15 bg-white/10 px-1 py-px align-middle font-sans text-[0.9em] leading-none"
  >
    {optionOrAlt}
  </kbd>
  {suffix}
</p>

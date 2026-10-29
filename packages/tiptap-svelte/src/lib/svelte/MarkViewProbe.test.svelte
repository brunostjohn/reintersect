<script module lang="ts">
  export const PROBE_CONTEXT = Symbol("markViewProbe");
</script>

<script lang="ts">
  import type { MarkViewProps } from "@tiptap/core";
  import { getContext } from "svelte";
  import MarkViewContent from "#lib/svelte/MarkViewContent.svelte";

  const { mark }: MarkViewProps = $props();

  const host = getContext<string | undefined>(PROBE_CONTEXT);
</script>

<span class="probe-chrome" data-probe-tone={mark.attrs.tone} data-probe-host={host}
  ><MarkViewContent /></span
>

<script lang="ts">
  import type { MarkViewProps } from "@tiptap/core";
  import { StoryGateSchema } from "@reintersect/effect/schema";
  import { Option, Schema } from "effect";
  import MarkViewContent from "#lib/svelte/MarkViewContent.svelte";
  import GateMark from "./GateMark.svelte";

  const { mark }: MarkViewProps = $props();

  const gate = $derived(
    Option.getOrNull(Schema.decodeUnknownOption(StoryGateSchema)(mark.attrs.gate)),
  );
</script>

<GateMark {gate}><MarkViewContent /></GateMark>

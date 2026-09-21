<script lang="ts">
  import Circle from "@lucide/svelte/icons/circle";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleDashed from "@lucide/svelte/icons/circle-dashed";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import CircleEllipsis from "@lucide/svelte/icons/circle-ellipsis";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import Copy from "@lucide/svelte/icons/copy";
  import { LinearReferenceColor } from "@reintersect/effect/schema/externalReferences";
  import { Schema } from "effect";

  interface Props {
    type: string | null;
    color: string | null;
  }

  const { type, color }: Props = $props();

  const icons = new Map([
    ["triage", CircleEllipsis],
    ["backlog", CircleDashed],
    ["unstarted", Circle],
    ["started", CircleDot],
    ["completed", CircleCheck],
    ["canceled", CircleX],
    ["duplicate", Copy],
  ]);
  const Icon = $derived(icons.get(type ?? "") ?? Circle);
  const safeColor = $derived(Schema.is(LinearReferenceColor)(color) ? color : "currentColor");
</script>

<Icon class="size-3.5 shrink-0" color={safeColor} aria-hidden="true" />

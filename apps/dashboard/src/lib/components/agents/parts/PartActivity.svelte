<script lang="ts">
  import type { PartActivity } from "$lib/components/agents/parts/activity";
  import BookDashedIcon from "@lucide/svelte/icons/book-dashed";
  import BrainIcon from "@lucide/svelte/icons/brain";
  import CircleIcon from "@lucide/svelte/icons/circle";
  import CircleHelpIcon from "@lucide/svelte/icons/circle-help";
  import PencilRulerIcon from "@lucide/svelte/icons/pencil-ruler";
  import PlugZapIcon from "@lucide/svelte/icons/plug-zap";
  import SearchIcon from "@lucide/svelte/icons/search";
  import { Shimmer } from "@reintersect/ui";
  import { ToolkitLogo } from "$lib/components/connections";

  interface Props {
    activity: PartActivity;
    shimmer: boolean;
  }

  const { activity, shimmer }: Props = $props();
</script>

<span
  data-activity-icon
  class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
>
  {#if activity.icon.type === "brain"}
    <BrainIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "connection"}
    <PlugZapIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "dot"}
    <CircleIcon class="size-2 shrink-0 fill-current" />
  {:else if activity.icon.type === "questions"}
    <CircleHelpIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "search"}
    <SearchIcon class="size-4 shrink-0" />
  {:else if activity.icon.type === "toolkit"}
    <ToolkitLogo slug={activity.icon.toolkitSlug} size="sm" />
  {:else if activity.icon.type === "tools"}
    <PencilRulerIcon class="size-4 shrink-0" />
  {:else}
    <BookDashedIcon class="size-4 shrink-0" />
  {/if}
</span>
<span class="min-w-0 leading-5">
  <Shimmer as="span" active={shimmer} class="block text-sm leading-5">
    {activity.label}
  </Shimmer>
</span>

<script lang="ts">
  import type { IntegrationActivity } from "./types";
  import BanIcon from "@lucide/svelte/icons/ban";
  import BlocksIcon from "@lucide/svelte/icons/blocks";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import Clock3Icon from "@lucide/svelte/icons/clock-3";
  import MousePointerClickIcon from "@lucide/svelte/icons/mouse-pointer-click";
  import ServerIcon from "@lucide/svelte/icons/server";
  import ShieldQuestionIcon from "@lucide/svelte/icons/shield-question";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { Shimmer } from "@reintersect/ui";

  interface Props {
    activity: IntegrationActivity;
    shimmer: boolean;
  }

  const { activity, shimmer }: Props = $props();
</script>

<span
  data-activity-icon
  class="inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0"
>
  {#if activity.icon === "block"}
    <BlocksIcon class="size-4" />
  {:else if activity.icon === "action"}
    <MousePointerClickIcon class="size-4" />
  {:else if activity.icon === "server"}
    <ServerIcon class="size-4" />
  {:else if activity.icon === "approval"}
    <ShieldQuestionIcon class="text-foreground size-4" />
  {:else if activity.icon === "approved"}
    <CircleCheckIcon class="size-4" />
  {:else if activity.icon === "denied"}
    <BanIcon class="size-4" />
  {:else if activity.icon === "expired"}
    <Clock3Icon class="size-4" />
  {:else}
    <TriangleAlertIcon class="text-destructive size-4" />
  {/if}
</span>
<span class="flex min-w-0 items-baseline leading-5">
  <Shimmer
    as="span"
    active={shimmer}
    class="line-clamp-2 min-w-0 text-sm leading-5 break-words tabular-nums"
  >
    {activity.label}
  </Shimmer>
</span>

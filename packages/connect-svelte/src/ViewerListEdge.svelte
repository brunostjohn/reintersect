<script lang="ts">
  import type { ViewerEdgeState } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";

  interface Props {
    edge: "start" | "end";
    status: ViewerEdgeState;
    top: number | null;
    height: number;
    spinner: boolean;
    onRetry: () => void;
  }

  const { edge, status, top, height, spinner, onRetry }: Props = $props();
</script>

<div
  class={[top !== null && "absolute inset-x-0", "flex items-center justify-center"]}
  style:top={top === null ? null : `${top}px`}
  style:height="{height}px"
  data-viewer-edge={edge}
>
  {#if status === "failed"}
    <Button variant="outline" size="sm" onclick={onRetry}>
      {m.common_actions_try_again()}
    </Button>
  {:else if status === "fetching" && spinner}
    <LoaderCircle
      class="size-5 animate-spin text-muted-foreground motion-reduce:animate-none"
      role="status"
      aria-label={m.common_status_loading()}
    />
  {/if}
</div>

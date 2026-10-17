<script module lang="ts">
  export interface AppLogListFixtureState {
    landed: boolean;
    failed: boolean;
    rows?: ReadonlyArray<{
      readonly id: string;
      readonly postId: string;
      readonly post?: { readonly promotedAt: number | null };
    }>;
  }
</script>

<script lang="ts">
  import type { AppStreamLogRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import AppLogSkeleton from "./AppLogSkeleton.svelte";

  interface Props {
    list: AppLogListFixtureState;
    skeleton: boolean;
    controller?: ZeroVirtualListController<AppStreamLogRow>;
  }

  let { list, skeleton, controller = $bindable() }: Props = $props();

  $effect.pre(() => {
    controller = {
      get loadedRows() {
        return list.landed ? (list.rows ?? []) : [];
      },
      get total() {
        return list.landed ? 1 : 0;
      },
      get complete() {
        return list.landed;
      },
      get error() {
        return list.failed
          ? { type: "error", retry: () => undefined, refetch: () => undefined }
          : undefined;
      },
      openingPending: false,
      navigationPending: false,
      navigationFailed: false,
    } as unknown as ZeroVirtualListController<AppStreamLogRow>;
  });
</script>

{#if list.landed}
  <div data-app-log-row="fixture"></div>
{:else if list.failed}
  <div data-app-log-error=""></div>
{:else if skeleton}
  <AppLogSkeleton />
{/if}

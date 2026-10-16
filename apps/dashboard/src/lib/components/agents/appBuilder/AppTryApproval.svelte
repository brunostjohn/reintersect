<script lang="ts">
  import type { ToolApprovalRow } from "$lib/components/agents/approvals";
  import type { AppTryApprovalPending } from "./types";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { ToolApproval } from "$lib/components/agents/approvals";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    pending: AppTryApprovalPending;
    row: ToolApprovalRow | undefined;
    nowMs: number;
  }

  const { pending, row, nowMs }: Props = $props();

  const appId = $derived(pending.request.appId);
  const ownApps = useZeroQuery(() => (appId === undefined ? undefined : queries.apps.mine({})));
  const iconAssetId = $derived(
    Option.getOrUndefined(Array.findFirst(ownApps.current ?? [], ({ id }) => id === appId))
      ?.iconAssetId ?? null,
  );
</script>

<ToolApproval
  request={pending.request}
  {row}
  status={pending.status}
  {nowMs}
  app={appId === undefined ? undefined : { appId, iconAssetId }}
  attribution={{ name: pending.request.appName }}
/>

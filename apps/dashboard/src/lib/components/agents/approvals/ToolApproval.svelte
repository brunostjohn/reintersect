<script lang="ts">
  import type { ToolApprovalRequestedOutput } from "@reintersect/background-jobs/ai/approvals";
  import type { BlockUiAttribution } from "@reintersect/tiptap-svelte/integrationBlocks";
  import type {
    ToolApprovalDecision,
    ToolApprovalRow,
    ToolApprovalStatus,
    ToolApprovalViewer,
  } from "./types";
  import { createMutation } from "@tanstack/svelte-query";
  import { Match } from "effect";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { eq } from "$lib/effect";
  import { decideFailureLine } from "./approvalFailure";
  import { decideToolApproval } from "./approvalQueries";
  import ToolApprovalCard from "./ToolApprovalCard.svelte";

  interface Props {
    request: ToolApprovalRequestedOutput;
    row: ToolApprovalRow | undefined;
    status: ToolApprovalStatus;
    nowMs: number;
    app?: { readonly appId: string; readonly iconAssetId: string | null };
    attribution?: BlockUiAttribution;
  }

  const { request, row, status, nowMs, app, attribution }: Props = $props();

  const auth = useAuthContext();

  let decided = $state<ToolApprovalStatus | undefined>(undefined);

  const decision = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["agentApprovals", "decide", request.approvalId],
      mutationFn: decideToolApproval,
      onSuccess: (outcome) => {
        decided = Match.value(outcome.status).pipe(
          Match.when("Approved", (): ToolApprovalStatus => "approved"),
          Match.when("Denied", (): ToolApprovalStatus => "denied"),
          Match.when("Expired", (): ToolApprovalStatus => "expired"),
          Match.exhaustive,
        );
      },
      onError: (error) => {
        decided = undefined;
        toast.error(decideFailureLine(error));
      },
    }),
  );

  const shown = $derived(status === "pending" ? (decided ?? status) : status);
  const viewer = $derived.by((): ToolApprovalViewer => {
    if (row === undefined) return "unknown";

    return row.memberId === auth.memberId ? "approver" : "observer";
  });

  const decide = (choice: ToolApprovalDecision) => {
    if (viewer !== "approver" || shown !== "pending") return;

    decided = choice === "approve" ? "approved" : "denied";
    decision.mutate({ approvalId: request.approvalId, decision: choice });
  };
</script>

<ToolApprovalCard
  {request}
  status={shown}
  {nowMs}
  {viewer}
  {app}
  {attribution}
  onApprove={() => decide("approve")}
  onDeny={() => decide("deny")}
/>

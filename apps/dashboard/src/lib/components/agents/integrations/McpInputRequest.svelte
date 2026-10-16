<script lang="ts">
  import type { McpInputRequestedOutput } from "@reintersect/background-jobs/ai/integrations";
  import type { McpInputAnswers, McpInputIssues } from "./mcpInputForm";
  import type { McpInputStatus } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { createMutation } from "@tanstack/svelte-query";
  import { Match, Option, Predicate } from "effect";
  import { toast } from "svelte-sonner";
  import {
    answerFailureLine,
    rpcFailureOf,
  } from "$lib/components/agents/approvals/approvalFailure";
  import { answerToolInput } from "$lib/components/agents/approvals/approvalQueries";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { eq } from "$lib/effect";
  import McpInputCard from "./McpInputCard.svelte";
  import { serverInputIssuesOf } from "./mcpInputForm";

  interface Props {
    request: McpInputRequestedOutput;
    nowMs: number;
    connectorApp?: { readonly appId: string; readonly iconAssetId: string | null };
  }

  const { request, nowMs, connectorApp }: Props = $props();

  const auth = useAuthContext();

  let decided = $state<McpInputStatus | undefined>(undefined);
  let issues = $state<McpInputIssues>({});

  const answer = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["agentApprovals", "answerInput", request.requestId],
      mutationFn: answerToolInput,
      onSuccess: (outcome) => {
        decided = Match.value(outcome.status).pipe(
          Match.when("Answered", (): McpInputStatus => "sent"),
          Match.when("Declined", (): McpInputStatus => "skipped"),
          Match.when("Expired", (): McpInputStatus => "expired"),
          Match.exhaustive,
        );
      },
      onError: (error) => {
        decided = Predicate.isTagged(rpcFailureOf(error), "AgentToolInputNotFoundError")
          ? "expired"
          : undefined;
        Option.match(serverInputIssuesOf(rpcFailureOf(error)), {
          onSome: (found) => {
            issues = found;
            toast.error(m.agent_approvals_input_invalid({ connectorName: request.connectorName }));
          },
          onNone: () => toast.error(answerFailureLine(error)),
        });
      },
    }),
  );

  const viewer = $derived(request.memberId === auth.memberId ? "requester" : "observer");
  const status = $derived(decided ?? (request.expiresAt <= nowMs ? "expired" : "pending"));

  const send = (answers: McpInputAnswers) => {
    if (status !== "pending") return;

    decided = "sent";
    issues = {};
    answer.mutate({ requestId: request.requestId, action: "accept", answers });
  };

  const skip = () => {
    if (status !== "pending") return;

    decided = "skipped";
    answer.mutate({ requestId: request.requestId, action: "decline" });
  };
</script>

<McpInputCard
  {request}
  {status}
  {viewer}
  {nowMs}
  {connectorApp}
  {issues}
  onSend={send}
  onSkip={skip}
/>

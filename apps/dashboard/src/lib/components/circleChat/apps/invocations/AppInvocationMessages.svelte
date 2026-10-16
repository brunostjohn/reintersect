<script lang="ts">
  import type { AppInvocationRowHeights } from "./appInvocationRowHeights.svelte";
  import type { AppInvocationRow } from "./types";
  import { cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useChatAppActions } from "$lib/components/circleChat/chat/chatAppActions";
  import { useZeroQuery } from "$lib/components/zero";
  import AppInvocationMessage from "./AppInvocationMessage.svelte";
  import { useAppInvocationActions } from "./appInvocationActions.svelte";
  import { canRerun } from "./commandRerun";
  import { invokedBy } from "./invokedBy";

  interface Props {
    invocations: ReadonlyArray<AppInvocationRow>;
    heights?: AppInvocationRowHeights;
    inline?: boolean;
    class?: string;
  }

  const { invocations, heights, inline = false, class: className }: Props = $props();

  const auth = useAuthContext();
  const me = useZeroQuery(() => queries.people.meMember());
  const actions = useAppInvocationActions();
  const runAppAction = useChatAppActions();

  const own = (invocation: AppInvocationRow) =>
    (invocation.invokerMemberId ?? auth.memberId) === auth.memberId;

  const invokedByOf = (invocation: AppInvocationRow) =>
    invokedBy(
      {
        ...invocation,
        invokerMemberId: invocation.invokerMemberId ?? auth.memberId,
        invoker: own(invocation) ? (me.current ?? invocation.invoker) : invocation.invoker,
      },
      auth.memberId,
    );

  const runAgainOf = (invocation: AppInvocationRow) => {
    if (invocation.kind === "Command") {
      return canRerun(invocation) ? () => actions.runAgain(invocation) : undefined;
    }

    const target = invocation.targetCommentId ?? invocation.targetMessageId;
    if (target == null) return undefined;

    return () => {
      actions.dismiss(invocation.id);
      runAppAction({
        installId: invocation.installId,
        actionId: invocation.name,
        appName: invocation.app?.name ?? "",
        messageId: target,
      });
    };
  };
</script>

{#if invocations.length > 0}
  <div class={cn("flex min-w-0 flex-col", className)} data-app-invocation-messages="">
    {#each invocations as invocation (invocation.id)}
      {@const mine = own(invocation)}

      <div {@attach heights?.measure(invocation.id)}>
        <AppInvocationMessage
          {invocation}
          invokedBy={invokedByOf(invocation)}
          {inline}
          sharing={mine && actions.isSharing(invocation.id)}
          onShare={mine ? () => actions.share(invocation.id) : undefined}
          onDismiss={mine ? () => actions.dismiss(invocation.id) : undefined}
          onRunAgain={mine ? runAgainOf(invocation) : undefined}
        />
      </div>
    {/each}
  </div>
{/if}

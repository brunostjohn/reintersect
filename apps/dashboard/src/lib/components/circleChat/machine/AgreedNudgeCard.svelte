<script lang="ts">
  import Handshake from "@lucide/svelte/icons/handshake";
  import { createId } from "@paralleldrive/cuid2";
  import { AGREEMENT_HOLD, agreementHeld } from "@reintersect/chat-structuring/status";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Shimmer } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Array, Duration, Order, pipe } from "effect";
  import { prefersReducedMotion } from "svelte/motion";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { agreedNudges } from "$lib/components/circleChat/cardRows";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import StatusWhy from "$lib/components/circleChat/primitives/StatusWhy.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import AgreedNudgeMore from "./AgreedNudgeMore.svelte";
  import {
    blurReveal,
    nudgeArrive,
    nudgeLeave,
    nudgeStateIn,
    nudgeStateOut,
    nudgeStateTransition,
  } from "./agreedMotion.svelte";
  import { nudgeStack, writingDecisions } from "./machineRows";

  interface Props {
    teamId: string;
    class?: string;
  }

  const { teamId, class: className }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const circleWritable = useCircleWritable();

  const nudgesQuery = useZeroQuery(() => queries.circleChat.agreedNudges({ teamId }));
  const confirm = useZeroMutation(() => ({
    mutator: mutators.circleChat.confirmAgreed,
    errorMessage: m.circle_chat_machine_agreed_confirm_failed(),
  }));
  const dismiss = useZeroMutation(() => ({
    mutator: mutators.circleChat.dismissAgreed,
    errorMessage: m.circle_chat_machine_agreed_dismiss_failed(),
  }));

  let selected = $state<string | null>(null);
  let nowMs = $state(Date.now());

  const rows = $derived(nudgesQuery.current ?? []);
  const agreed = $derived(agreedNudges(rows, auth.memberId));
  const nudges = $derived(
    Array.filter(agreed, ({ agreedAt }) => agreementHeld({ agreedAt, now: nowMs })),
  );
  const nextHeldAt = $derived(
    pipe(
      agreed,
      Array.map(({ agreedAt }) => agreedAt + Duration.toMillis(AGREEMENT_HOLD)),
      Array.filter((heldAt) => heldAt > nowMs),
      Array.match({ onEmpty: () => null, onNonEmpty: Array.min(Order.number) }),
    ),
  );
  const stack = $derived(nudgeStack({ nudges, selected }));
  const writing = $derived(
    stack.current !== null && writingDecisions(rows).has(stack.current.postId),
  );
  const settle = $derived(writing && !prefersReducedMotion.current);

  const makeDecision = (postId: string) => {
    void confirm.mutate({
      teamId,
      postId,
      decisionRunId: createId(),
      resultDecisionId: createId(),
      correctionId: createId(),
    });
  };

  const notYet = (postId: string) => {
    void dismiss.mutate({ teamId, postId, dismissedAt: Date.now(), correctionId: createId() });
  };

  $effect(() => {
    if (nextHeldAt === null) return;

    const timer = setTimeout(() => (nowMs = Date.now()), nextHeldAt - Date.now());

    return () => clearTimeout(timer);
  });
</script>

{#if stack.current && circleWritable.current}
  {@const nudge = stack.current}
  <section
    class={cn("@container/agreed origin-bottom px-2 pb-1.5 pt-1 sm:px-4", className)}
    aria-label={m.circle_chat_machine_agreed_region({ title: nudge.title })}
    data-agreed-nudge={nudge.postId}
    in:nudgeArrive
    out:nudgeLeave
  >
    <div
      class={cn(
        "grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-2xl border border-dashed border-border bg-background p-3",
        "[@container_agreed_(min-width:34rem)]:grid-cols-[2.5rem_minmax(0,1fr)_auto] [@container_agreed_(min-width:34rem)]:content-center [@container_agreed_(min-width:34rem)]:gap-y-0.5",
      )}
    >
      <span
        class="flex size-10 items-center justify-center rounded-full bg-muted [@container_agreed_(min-width:34rem)]:row-span-2"
        aria-hidden="true"
      >
        <Handshake class="size-[18px] text-emerald-600 dark:text-emerald-400" />
      </span>

      <div class="flex min-w-0 flex-col gap-0.5">
        <div class="flex h-5 min-w-0 items-center gap-1.5">
          <span class="truncate text-xs font-medium leading-4 text-muted-foreground">
            {m.circle_chat_machine_agreed_heading()}
          </span>
          {#if stack.others.length > 0}
            <AgreedNudgeMore others={stack.others} onselect={(postId) => (selected = postId)} />
          {/if}
        </div>
        {#key nudge.postId}
          <button
            type="button"
            class="max-w-full self-start truncate rounded-sm text-start text-sm font-medium leading-5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={m.circle_chat_label_open({ title: nudge.title })}
            onclick={() => interaction.openConversation(nudge.postId, "agreed_nudge")}
            in:blurReveal
            data-agreed-title=""
            {@attach interaction.paneIntent?.attach({ postId: nudge.postId })}
          >
            {nudge.title}
          </button>
        {/key}
      </div>

      <div
        class="col-span-2 flex min-h-10 min-w-0 items-start [@container_agreed_(min-width:34rem)]:col-span-1 [@container_agreed_(min-width:34rem)]:col-start-2 [@container_agreed_(min-width:34rem)]:min-h-0"
      >
        {#key nudge.postId}
          <div class="flex min-w-0" in:blurReveal>
            <StatusWhy
              label={m.circle_chat_machine_agreed_why_label()}
              cited={nudge.why}
              side="top"
              onjump={interaction.jumpToMessage}
            >
              {#snippet trigger(triggerProps)}
                <button
                  {...triggerProps}
                  type="button"
                  class="flex min-w-0 max-w-full rounded-sm text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&:hover_[data-machine-text]]:text-foreground/80"
                  data-agreed-statement=""
                >
                  {#if nudge.statement}
                    <MachineText wrap class="text-sm leading-5">
                      <span class="line-clamp-2">{nudge.statement}</span>
                    </MachineText>
                  {:else}
                    <span class="line-clamp-2 text-sm leading-5 text-muted-foreground">
                      {nudge.why.snippet}
                    </span>
                  {/if}
                </button>
              {/snippet}
            </StatusWhy>
          </div>
        {/key}
      </div>

      <div
        class="col-span-2 mt-1 grid h-8 min-w-0 items-center [@container_agreed_(min-width:34rem)]:col-span-1 [@container_agreed_(min-width:34rem)]:mt-0 [@container_agreed_(min-width:34rem)]:col-start-3 [@container_agreed_(min-width:34rem)]:row-span-2 [@container_agreed_(min-width:34rem)]:row-start-1 [@container_agreed_(min-width:34rem)]:ms-3"
      >
        <div
          class={cn(
            "col-start-1 row-start-1 flex items-center justify-end gap-1 origin-right",
            writing && "invisible opacity-0",
            settle && "scale-[0.97] blur-[2px]",
          )}
          style:transition={nudgeStateTransition()}
          inert={writing}
          data-agreed-actions=""
        >
          <Button
            variant="ghost"
            class="h-8 px-3 text-[13px] text-muted-foreground hover:text-foreground"
            onclick={() => notYet(nudge.postId)}
          >
            {m.circle_chat_machine_agreed_not_yet()}
          </Button>
          <Button class="h-8 px-3 text-[13px]" onclick={() => makeDecision(nudge.postId)}>
            {m.circle_chat_machine_agreed_confirm()}
          </Button>
        </div>

        {#if writing}
          <div
            class="col-start-1 row-start-1 flex h-8 min-w-0 items-center [@container_agreed_(min-width:34rem)]:justify-end"
            in:nudgeStateIn
            out:nudgeStateOut
            data-agreed-writing=""
          >
            <Shimmer as="p" phase="global" class="text-[13px] leading-5 text-muted-foreground">
              {m.circle_chat_machine_agreed_writing()}
            </Shimmer>
          </div>
        {/if}
      </div>
    </div>
  </section>
{/if}

<script lang="ts">
  import type { CitedMessage } from "$lib/components/circleChat/types";
  import Handshake from "@lucide/svelte/icons/handshake";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Option, pipe } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { nudgeArrive, nudgeLeave } from "$lib/components/circleChat/machine/agreedMotion.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import StatusWhy from "$lib/components/circleChat/primitives/StatusWhy.svelte";
  import { contentText } from "$lib/components/circleChat/rowContent";
  import { memberAuthor } from "$lib/components/circleChat/rowLabels";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { dmAgreed } from "./dmAgreed";

  interface Props {
    partnerId: string;
    class?: string;
  }

  const { partnerId, class: className }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();

  const stateQuery = useZeroQuery(() => queries.dmExtras.pairState({ personId: partnerId }));
  const agreed = $derived(dmAgreed(stateQuery.current));
  const evidenceQuery = useZeroQuery(() =>
    agreed?.messageId
      ? queries.people.oneSingularMessage({ id: agreed.messageId, personId: partnerId })
      : undefined,
  );
  const dismiss = useZeroMutation(() => ({
    mutator: mutators.dm.dismissAgreed,
    errorMessage: m.dm_extras_agreed_dismiss_failed(),
  }));

  const why = $derived(
    pipe(
      Option.fromNullable(evidenceQuery.current),
      Option.map(
        (message): CitedMessage => ({
          messageId: message.id,
          author: memberAuthor(message.fromMember, {
            memberId: message.fromMemberId,
            viewerId: auth.memberId,
          }),
          snippet: contentText(message.content),
          at: message.createdAt,
        }),
      ),
      Option.getOrNull,
    ),
  );
  const statement = $derived(agreed?.statement ?? why?.snippet ?? null);

  const dismissAgreed = () => {
    if (dismiss.isPending) return;

    void dismiss.mutate({ partnerMemberId: partnerId, dismissedAt: Date.now() });
  };
</script>

{#snippet statementText(text: string)}
  <MachineText wrap class="text-sm leading-5">
    <span class="line-clamp-2">{text}</span>
  </MachineText>
{/snippet}

{#if agreed}
  <section
    class={cn("origin-top px-2 pt-2 sm:px-4", className)}
    aria-label={m.dm_extras_agreed_heading()}
    data-dm-agreed=""
    in:nudgeArrive
    out:nudgeLeave
  >
    <div
      class="flex items-center gap-3 rounded-2xl border border-dashed border-border bg-background p-3 shadow-md"
    >
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted"
        aria-hidden="true"
      >
        <Handshake class="size-[18px] text-emerald-600 dark:text-emerald-400" />
      </span>

      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="truncate text-xs font-medium leading-4 text-muted-foreground">
          {m.dm_extras_agreed_heading()}
        </span>
        {#if statement && why}
          <div class="flex min-w-0">
            <StatusWhy
              label={m.dm_extras_agreed_why_label()}
              cited={why}
              side="bottom"
              onjump={interaction.jumpToMessage}
            >
              {#snippet trigger(triggerProps)}
                <button
                  {...triggerProps}
                  type="button"
                  class="flex min-w-0 max-w-full rounded-sm text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&:hover_[data-machine-text]]:text-foreground/80"
                  data-dm-agreed-statement=""
                >
                  {@render statementText(statement)}
                </button>
              {/snippet}
            </StatusWhy>
          </div>
        {:else if statement}
          {@render statementText(statement)}
        {/if}
      </div>

      <Button
        variant="ghost"
        class="h-8 shrink-0 px-3 text-[13px] text-muted-foreground hover:text-foreground"
        onclick={dismissAgreed}
      >
        {m.common_actions_dismiss()}
      </Button>
    </div>
  </section>
{/if}

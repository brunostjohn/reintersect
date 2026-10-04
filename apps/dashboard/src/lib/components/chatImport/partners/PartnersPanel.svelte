<script module lang="ts">
  import { Schedule } from "effect";

  const CIRCLES_CREATED_RETRY = Schedule.exponential("500 millis").pipe(
    Schedule.jittered,
    Schedule.intersect(Schedule.recurs(5)),
  );

  const SKELETON_ROWS = ["first", "second"] as const;
</script>

<script lang="ts">
  import type { ChatImportReviewableStepPanelProps } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { ChatImportStateError } from "@reintersect/effect/errors";
  import { Skeleton } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { watch } from "runed";
  import { SvelteSet } from "svelte/reactivity";
  import { toast } from "svelte-sonner";
  import { ChatImportRPCClient } from "$lib/components/chatImport/chatImportRpcClient";
  import CirclesCreationFailed from "$lib/components/chatImport/circles/CirclesCreationFailed.svelte";
  import { CIRCLES_CREATING_LINE } from "$lib/components/chatImport/circles/circlesCopy";
  import { LOAD_FAILED_LINE } from "$lib/components/chatImport/copy";
  import StatusLine from "$lib/components/chatImport/StatusLine.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { eq } from "$lib/effect";
  import PartnerChannelRow from "./PartnerChannelRow.svelte";
  import { circlesReady, connectChannelIds, partnerChannels } from "./partnerChannels";
  import { partnersCtaLabel } from "./partnerCopy";
  import { partnersView } from "./partnersView";

  interface Props extends ChatImportReviewableStepPanelProps {
    connect: boolean | undefined;
  }

  interface ConfirmPartnersPayload {
    readonly importId: string;
    readonly connectChannelIds: readonly string[];
  }

  const { importState, actions, reviewing, onBack, onContinue, connect }: Props = $props();

  const switchedOff = new SvelteSet<string>();

  let queued = $state(false);

  const row = $derived(importState.current);
  const entries = $derived(row && (connect === true || reviewing) ? partnerChannels(row) : []);
  const view = $derived(partnersView({ row, connect, reviewing, entries: entries.length }));
  const chosen = $derived(connect === true ? connectChannelIds(entries, switchedOff) : []);
  const ready = $derived(circlesReady(entries, chosen));

  const confirm = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["chatImport", "confirmPartners"],
      mutationFn: (payload: ConfirmPartnersPayload) =>
        Effect.gen(function* () {
          const client = yield* ChatImportRPCClient;

          return yield* client.ConfirmChatImportPartners(payload).pipe(
            Effect.retry({
              schedule: CIRCLES_CREATED_RETRY,
              while: (error: unknown) =>
                error instanceof ChatImportStateError && error.expected === "circlesCreated",
            }),
          );
        }).pipe(Effect.provide(ChatImportRPCClient.Default)),
      onError: (error) => {
        captureException(error);
        toast.error(m.chat_import_action_failure_confirm_partners());
      },
    }),
  );

  const settling = $derived(confirm.isSuccess && row?.wizardStep === "partners");
  const waiting = $derived(queued && !ready && view === "choosing");
  const busy = $derived(confirm.isPending || settling || waiting);

  const submit = () => {
    if (!row) return;

    confirm.mutate({ importId: row.id, connectChannelIds: chosen });
  };

  const proceed = () => {
    if (ready) {
      submit();
      return;
    }

    queued = true;
  };

  const toggle = (id: string, checked: boolean) => {
    if (checked) switchedOff.delete(id);
    else switchedOff.add(id);
  };

  watch(
    () => queued && ready && view === "choosing",
    (go) => {
      if (!go) return;

      queued = false;
      submit();
    },
  );

  watch(
    () => view === "passThrough" && connect === false && row?.wizardStep === "partners",
    (passThrough) => {
      if (passThrough) submit();
    },
  );
</script>

{#snippet list(locked: boolean)}
  <div class="overflow-hidden rounded-xl border border-border/70">
    <ul
      class="max-h-[min(60vh,30rem)] divide-y divide-border/50 overflow-y-auto overscroll-contain"
      aria-label={m.chat_import_partners_list_label()}
    >
      {#each entries as entry (entry.id)}
        <PartnerChannelRow
          {entry}
          checked={reviewing ? entry.connected : !switchedOff.has(entry.id)}
          {locked}
          onCheckedChange={(checked) => toggle(entry.id, checked)}
        />
      {/each}
    </ul>
  </div>
{/snippet}

{#if importState.error}
  <p class="text-[13px] text-muted-foreground" role="alert">{LOAD_FAILED_LINE}</p>
{:else if view === "loading"}
  <div class="overflow-hidden rounded-xl border border-border/70" role="status">
    <ul class="divide-y divide-border/50" aria-hidden="true">
      {#each SKELETON_ROWS as key (key)}
        <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
          <Skeleton class="size-8 shrink-0 rounded-[20%]" />
          <span class="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton class="h-3.5 w-32 rounded-sm" />
            <Skeleton class="h-3 w-48 max-w-full rounded-sm" />
          </span>
          <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
        </li>
      {/each}
    </ul>
  </div>
{:else if view === "creationFailed" && row}
  {#if entries.length > 0}
    <div class="mb-4">{@render list(true)}</div>
  {/if}

  <CirclesCreationFailed {row} {actions} {onBack} />
{:else if view === "passThrough"}
  <ul
    class="flex flex-col rounded-xl border border-border/70 px-4 py-4 text-[13px] leading-5 sm:px-5"
    role="status"
    aria-live="polite"
  >
    <StatusLine status="pending">{m.common_status_saving()}</StatusLine>
  </ul>
{:else if view === "empty"}
  <p
    class="text-pretty rounded-xl border border-border/70 px-4 py-4 text-[13px] leading-5 text-muted-foreground sm:px-5"
  >
    {m.chat_import_partners_empty()}
  </p>
{:else}
  {@render list(reviewing || busy)}

  {#if view === "choosing" && !ready}
    <ul class="mt-3 flex flex-col text-[13px] leading-5" role="status" aria-live="polite">
      <StatusLine status="pending">
        {waiting ? m.chat_import_partners_waiting() : CIRCLES_CREATING_LINE}
      </StatusLine>
    </ul>
  {/if}
{/if}

{#if row && reviewing && view !== "creationFailed"}
  <StepActions
    primaryLabel={m.common_actions_continue()}
    onPrimary={onContinue}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{:else if row && view !== "creationFailed"}
  <StepActions
    primaryLabel={entries.length === 0
      ? m.common_actions_continue()
      : partnersCtaLabel(chosen.length)}
    onPrimary={proceed}
    primaryLoading={busy || connect === undefined}
    skippable
    skipLabel={m.common_actions_back()}
    onSkip={onBack}
  />
{/if}

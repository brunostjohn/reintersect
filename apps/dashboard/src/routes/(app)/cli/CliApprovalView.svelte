<script lang="ts">
  import type {
    CliApprovalViewState,
    CliDecision,
    CliDeviceRequest,
    CliPending,
    CliRequestProblem,
  } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import History from "@lucide/svelte/icons/history";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import PlugZap from "@lucide/svelte/icons/plug-zap";
  import SearchX from "@lucide/svelte/icons/search-x";
  import ShieldAlert from "@lucide/svelte/icons/shield-alert";
  import ShieldX from "@lucide/svelte/icons/shield-x";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import { m } from "@reintersect/copy/messages";
  import { Button, Checkbox, Label } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import CliDevicePanel from "./CliDevicePanel.svelte";
  import CliHeader from "./CliHeader.svelte";
  import CliNotice from "./CliNotice.svelte";
  import CliSkeleton from "./CliSkeleton.svelte";

  interface Props {
    view: CliApprovalViewState;
    pending?: CliPending;
    onapprove: (request: CliDeviceRequest) => void;
    ondeny: (request: CliDeviceRequest) => void;
    onretry: () => void;
  }

  const { view, pending, onapprove, ondeny, onretry }: Props = $props();

  const confirmId = $props.id();

  let codeConfirmed = $state(false);

  const DECISION_HEADERS = {
    pending: {
      icon: SquareTerminal,
      tone: "neutral",
      title: () => m.apps_cli_title(),
      body: () => m.apps_cli_pending_body(),
    },
    approved: {
      icon: CircleCheck,
      tone: "success",
      title: () => m.apps_cli_approved_title(),
      body: () => m.apps_cli_approved_body(),
    },
    denied: {
      icon: ShieldX,
      tone: "neutral",
      title: () => m.apps_cli_denied_title(),
      body: () => m.apps_cli_denied_body(),
    },
  } as const;

  const USED_LINES = {
    approved: () => m.apps_cli_used_approved(),
    denied: () => m.apps_cli_used_denied(),
  } as const satisfies Record<CliDecision, () => string>;

  const PROBLEM_LINES = {
    keyUnavailable: () => m.apps_cli_key_unavailable(),
    failed: () => m.apps_cli_action_failed(),
  } as const satisfies Record<CliRequestProblem, () => string>;

  const ACTION_LABELS = {
    approve: { idle: () => m.apps_cli_approve(), busy: () => m.apps_cli_approving() },
    deny: { idle: () => m.apps_cli_deny(), busy: () => m.apps_cli_denying() },
  } as const satisfies Record<CliPending, { idle: () => string; busy: () => string }>;

  const CTA_CLASS =
    "bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80";
</script>

{#snippet home()}
  <Button href={resolve("/")} variant="outline">{m.apps_cli_back_home()}</Button>
{/snippet}

{#snippet steadyLabel(action: CliPending)}
  {@const labels = ACTION_LABELS[action]}
  {@const busy = pending === action}
  <span class="grid">
    <span class="col-start-1 row-start-1" class:invisible={busy} aria-hidden={busy}>
      {labels.idle()}
    </span>
    <span
      class="col-start-1 row-start-1 inline-flex items-center justify-center gap-2"
      class:invisible={!busy}
      aria-hidden={!busy}
    >
      <LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {labels.busy()}
    </span>
  </span>
{/snippet}

{#if view._tag === "pending" || view._tag === "approved" || view._tag === "denied"}
  {@const header = DECISION_HEADERS[view._tag]}
  <section class="flex flex-col gap-8">
    {#key view._tag}
      <CliHeader
        icon={header.icon}
        tone={header.tone}
        title={header.title()}
        body={header.body()}
      />
    {/key}
    <CliDevicePanel request={view.request} stage={view._tag} />
    {#if view._tag === "pending"}
      {@const request = view.request}
      <div class="flex flex-col gap-3">
        <p class="flex gap-2.5 text-pretty text-[13px] leading-5 text-foreground">
          <span class="flex h-[1lh] shrink-0 items-center">
            <ShieldAlert class="size-4 text-warning" aria-hidden="true" />
          </span>
          {m.apps_cli_warning()}
        </p>
        <div class="flex items-start gap-3 rounded-lg border border-border/70 px-3 py-3">
          <span class="flex h-[1lh] shrink-0 items-center text-[13px] leading-5">
            <Checkbox
              id={confirmId}
              bind:checked={codeConfirmed}
              disabled={pending !== undefined}
            />
          </span>
          <Label for={confirmId} class="text-pretty text-[13px] font-medium leading-5">
            {m.apps_cli_confirm_code()}
          </Label>
        </div>
        {#if view.problem}
          <p class="flex gap-2.5 text-pretty text-[13px] leading-5 text-destructive" role="alert">
            <span class="flex h-[1lh] shrink-0 items-center">
              <CircleAlert class="size-4" aria-hidden="true" />
            </span>
            {PROBLEM_LINES[view.problem]()}
          </p>
        {/if}
      </div>
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-pretty text-[13px] text-muted-foreground">{m.apps_cli_approve_note()}</p>
        <div class="flex flex-col-reverse gap-2 sm:ml-auto sm:shrink-0 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={pending !== undefined}
            onclick={() => ondeny(request)}
          >
            {@render steadyLabel("deny")}
          </Button>
          <Button
            type="button"
            class={CTA_CLASS}
            disabled={pending !== undefined || !codeConfirmed}
            onclick={() => onapprove(request)}
          >
            {@render steadyLabel("approve")}
          </Button>
        </div>
      </div>
    {:else if view._tag === "approved"}
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-pretty text-[13px] text-muted-foreground">{m.apps_cli_approved_note()}</p>
        <Button
          href={resolve("/(app)/settings/developer/api-keys")}
          variant="outline"
          class="sm:ml-auto sm:shrink-0"
        >
          {m.apps_cli_manage_keys()}
        </Button>
      </div>
    {:else}
      <div class="flex sm:justify-end">{@render home()}</div>
    {/if}
  </section>
{:else if view._tag === "failed"}
  <CliNotice
    icon={CircleAlert}
    title={m.apps_cli_load_failed_title()}
    body={m.common_feedback_check_connection_then_try_again()}
    alert
  >
    <Button variant="outline" onclick={onretry}>{m.common_actions_try_again()}</Button>
  </CliNotice>
{:else if view._tag === "notFound"}
  <CliNotice
    icon={SearchX}
    tone="warning"
    title={m.apps_cli_not_found_title()}
    body={m.apps_cli_not_found_body()}
  >
    <Button href={resolve("/(app)/cli")} variant="outline">{m.apps_cli_enter_code()}</Button>
  </CliNotice>
{:else if view._tag === "used"}
  <CliNotice icon={History} title={m.apps_cli_used_title()} body={USED_LINES[view.decision]()}>
    {@render home()}
  </CliNotice>
{:else if view._tag === "unavailable"}
  <CliNotice
    icon={PlugZap}
    title={m.apps_cli_unavailable_title()}
    body={m.apps_cli_unavailable_body()}
  >
    {@render home()}
  </CliNotice>
{:else}
  <CliSkeleton />
{/if}

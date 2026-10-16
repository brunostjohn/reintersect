<script lang="ts">
  import type { McpInputRequestedOutput } from "@reintersect/background-jobs/ai/integrations";
  import type { PropsValues } from "$lib/components/editor/adapters/integrationPropsForm";
  import type { McpInputAnswers, McpInputIssues } from "./mcpInputForm";
  import type { McpInputStatus, McpInputViewer } from "./types";
  import BanIcon from "@lucide/svelte/icons/ban";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import Clock3Icon from "@lucide/svelte/icons/clock-3";
  import ShieldAlertIcon from "@lucide/svelte/icons/shield-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Either, Option, Record } from "effect";
  import { untrack } from "svelte";
  import { approvalRemainingLabel } from "$lib/components/agents/approvals/approvalRequest";
  import { AppLogo } from "$lib/components/apps";
  import IntegrationPropsFields from "$lib/components/editor/integrations/IntegrationPropsFields.svelte";
  import McpServerTile from "$lib/components/ui/settings/parts/organisation/integrations/mcpServers/McpServerTile.svelte";
  import { initialInputValues, inputAnswersOf, inputSectionsOf } from "./mcpInputForm";

  interface Props {
    request: McpInputRequestedOutput;
    status: McpInputStatus;
    viewer: McpInputViewer;
    nowMs: number;
    connectorApp?: { readonly appId: string; readonly iconAssetId: string | null };
    issues?: McpInputIssues;
    onSend?: (answers: McpInputAnswers) => void;
    onSkip?: () => void;
  }

  const {
    request,
    status,
    viewer,
    nowMs,
    connectorApp,
    issues = {},
    onSend,
    onSkip,
  }: Props = $props();

  const idPrefix = $props.id();
  const titleId = `${idPrefix}-title`;

  const sections = $derived(Option.getOrUndefined(inputSectionsOf(request)));

  let values = $state<Readonly<Record<string, PropsValues>>>(
    untrack(() => (sections === undefined ? {} : initialInputValues(sections))),
  );
  let localIssues = $state<McpInputIssues>({});

  const connectorName = $derived(request.connectorName);
  const remaining = $derived(approvalRemainingLabel(request.expiresAt - nowMs));
  const answering = $derived(status === "pending" && viewer === "requester");
  const showsForm = $derived(
    sections !== undefined && (answering || sections.some(({ message }) => message !== undefined)),
  );
  const shownIssues = $derived(Record.isEmptyRecord(localIssues) ? issues : localIssues);
  const resolvedLine = $derived.by(() => {
    if (status === "sent") return m.agent_approvals_input_status_sent({ connectorName });
    if (status === "skipped") return m.common_status_skipped();
    if (status === "expired") return m.agent_approvals_status_expired();

    return "";
  });

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (sections === undefined) return;

    Either.match(inputAnswersOf(sections, values), {
      onLeft: (problems) => {
        localIssues = problems;
      },
      onRight: (answers) => {
        localIssues = {};
        onSend?.(answers);
      },
    });
  };

  const change = (key: string) => (field: string, value: string | boolean) => {
    values = { ...values, [key]: { ...values[key], [field]: value } };
  };
</script>

<section
  aria-labelledby={titleId}
  class="bg-muted/40 flex flex-col gap-3 rounded-xl p-3 text-[13px] leading-[1.4]"
>
  <header class="flex items-center gap-2.5">
    {#if connectorApp}
      <AppLogo
        appId={connectorApp.appId}
        name={connectorName}
        iconAssetId={connectorApp.iconAssetId}
      />
    {:else}
      <McpServerTile />
    {/if}
    <div class="flex min-w-0 flex-1 flex-col">
      <p id={titleId} class="text-foreground text-sm leading-5 font-medium text-pretty">
        {m.agent_approvals_input_title({ connectorName })}
      </p>
      <p class="text-muted-foreground truncate text-xs">{request.toolTitle}</p>
    </div>
  </header>

  <p class="text-muted-foreground flex items-start gap-1.5 text-pretty">
    <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
      <ShieldAlertIcon class="size-3.5" />
    </span>
    <span>{m.agent_approvals_input_source({ connectorName })}</span>
  </p>

  {#if sections === undefined}
    <p class="text-foreground/90 text-pretty">
      {m.agent_approvals_input_unanswerable({ connectorName })}
    </p>
  {:else if showsForm}
    <form
      class="flex flex-col gap-5 py-1"
      autocomplete="off"
      novalidate
      onsubmit={submit}
      id="{idPrefix}-form"
    >
      {#each sections as section (section.key)}
        <div class="flex flex-col gap-4">
          {#if section.message}
            <blockquote
              aria-label={m.agent_approvals_input_message_label({ connectorName })}
              class="border-border text-foreground/90 border-s-2 ps-3 break-words whitespace-pre-line"
            >
              {section.message}
            </blockquote>
          {/if}
          {#if answering && section.form.fields.length > 0}
            <IntegrationPropsFields
              idPrefix="{idPrefix}-{section.key}"
              fields={section.form.fields}
              values={values[section.key] ?? {}}
              issues={shownIssues[section.key] ?? {}}
              onchange={change(section.key)}
            />
          {/if}
        </div>
      {/each}
    </form>
  {/if}

  <footer class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
    {#if status === "pending"}
      <div class="text-muted-foreground flex min-w-0 flex-col gap-0.5">
        <p class="flex items-center gap-1.5 tabular-nums">
          <Clock3Icon class="size-3.5 shrink-0" aria-hidden="true" />
          {remaining}
        </p>
        {#if viewer === "observer"}
          <p class="text-pretty">{m.agent_approvals_input_requester_only()}</p>
        {/if}
      </div>

      {#if viewer === "requester"}
        <div class="ms-auto flex items-center gap-2">
          <Button variant="outline" size="sm" class="h-8 rounded-full" onclick={onSkip}>
            {m.agent_approvals_input_skip()}
          </Button>
          {#if sections !== undefined}
            <Button type="submit" form="{idPrefix}-form" size="sm" class="h-8 rounded-full">
              {m.common_actions_send()}
            </Button>
          {/if}
        </div>
      {/if}
    {:else}
      <p class="text-muted-foreground flex items-center gap-1.5">
        {#if status === "sent"}
          <CircleCheckIcon class="text-success size-3.5 shrink-0" aria-hidden="true" />
        {:else if status === "skipped"}
          <BanIcon class="size-3.5 shrink-0" aria-hidden="true" />
        {:else}
          <Clock3Icon class="size-3.5 shrink-0" aria-hidden="true" />
        {/if}
        {resolvedLine}
      </p>
    {/if}
  </footer>
  <span class="sr-only" role="status">{resolvedLine}</span>
</section>

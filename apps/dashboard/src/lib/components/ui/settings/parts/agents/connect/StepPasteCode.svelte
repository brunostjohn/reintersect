<script lang="ts">
  import type { ModelConnectOwner } from "@reintersect/backend/client";
  import type { ModelProvider } from "@reintersect/database";
  import type { ConnectOutcome, PasteSetupFlow } from "@reintersect/effect/schema";
  import type { ConnectFailure } from "./connectFlow.svelte";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import Check from "@lucide/svelte/icons/check";
  import ClipboardPaste from "@lucide/svelte/icons/clipboard-paste";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { parseAuthorizationGrant } from "@reintersect/effect/schema";
  import { Button, Input, Label } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import { eq, ModelRPCClient } from "$lib/effect";
  import { failureMessage } from "./connectFlow.svelte";

  interface Props {
    provider: ModelProvider;
    owner: ModelConnectOwner;
    flow: PasteSetupFlow;
    failure: ConnectFailure | null;
    onConnected: (outcome: ConnectOutcome) => void;
    onFailure: (error: unknown) => void;
    onBack: () => void;
  }

  const { provider, owner, flow, failure, onConnected, onFailure, onBack }: Props = $props();

  let value = $state("");
  let touched = $state(false);
  let clipboardBlocked = $state(false);

  const fromDeadPage = $derived(flow.callback === "DeadLoopback");

  const grant = $derived(parseAuthorizationGrant(value));
  const providerError = $derived(Option.getOrNull(grant.error));
  const looksComplete = $derived(
    Option.isSome(grant.code) && Option.isSome(grant.state) && !providerError,
  );
  const isEmpty = $derived(value.trim().length === 0);

  const localProblem = $derived.by(() => {
    if (isEmpty || looksComplete) return null;
    if (providerError) return m.settings_agents_connect_provider_reported({ error: providerError });

    return fromDeadPage
      ? m.settings_agents_connect_incomplete_address()
      : m.settings_agents_connect_incomplete_code();
  });

  const shownProblem = $derived.by(() => {
    if (failure) return failureMessage(failure);

    return touched ? localProblem : null;
  });

  const completeMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["model-provider", "complete-oauth", provider, owner],
      mutationFn: Effect.fnUntraced(function* (raw: string) {
        const client = yield* ModelRPCClient;

        return yield* client.CompleteOauth({ provider, grant: raw, owner });
      }),
    }),
  );

  const pasteFromClipboard = async () => {
    try {
      value = await navigator.clipboard.readText();
      touched = true;
    } catch {
      clipboardBlocked = true;
    }
  };

  const submit = () =>
    completeMutation.mutate(value, {
      onSuccess: ({ outcome }) => onConnected(outcome),
      onError: (error) => onFailure(error),
    });
</script>
<div class="space-y-4">
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <Label for="authorization-grant">
        {fromDeadPage
          ? m.settings_agents_connect_page_address_label()
          : m.settings_agents_connect_authorization_code_label()}
      </Label>
      {#if looksComplete}
        <span class="flex items-center gap-1 text-[13px] font-medium text-brand-600">
          <Check class="size-3.5" />
          {m.settings_agents_connect_looks_right()}
        </span>
      {/if}
    </div>
    <div class="flex gap-2">
      <Input
        id="authorization-grant"
        type="text"
        bind:value
        onblur={() => (touched = true)}
        disabled={completeMutation.isPending}
        spellcheck={false}
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        class="font-mono text-sm"
        aria-invalid={shownProblem ? "true" : undefined}
        aria-describedby={shownProblem ? "authorization-grant-problem" : undefined}
      />
      <Button
        variant="outline"
        onclick={pasteFromClipboard}
        disabled={completeMutation.isPending}
        aria-label={m.settings_agents_connect_paste_from_clipboard()}
      >
        <ClipboardPaste class="size-4" />
      </Button>
    </div>

    {#if shownProblem}
      <p id="authorization-grant-problem" role="alert" class="text-[13px] text-destructive">
        {shownProblem}
      </p>
    {:else if clipboardBlocked}
      <p class="text-[13px] text-muted-foreground">
        {m.settings_agents_connect_clipboard_paste_blocked_prefix()}
        <!-- i18n-ignore: keyboard shortcut -->
        {navigator.platform.includes("Mac")
          ? "⌘V"
          : "Ctrl+V"}
        {m.settings_agents_connect_clipboard_paste_blocked_suffix()}
      </p>
    {:else if fromDeadPage}
      <p class="text-[13px] text-muted-foreground">
        {m.settings_agents_connect_dead_page_hint()}
      </p>
    {:else}
      <p class="text-[13px] text-muted-foreground">
        {m.settings_agents_connect_code_hint_prefix()}
        <code class="font-mono">#</code>.
      </p>
    {/if}
  </div>
  <div class="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
    <div class="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        onclick={onBack}
        disabled={completeMutation.isPending}
        class="text-muted-foreground"
      >
        <ArrowLeft class="size-3.5" />
        {m.common_actions_back()}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class="text-muted-foreground"
        onclick={() => window.open(flow.authoriseUrl, "_blank", "noopener,noreferrer")}
      >
        {m.settings_agents_connect_reopen_page()}
      </Button>
    </div>
    <Button
      class="bg-brand-600 text-white shadow-sm hover:bg-brand-700"
      disabled={!looksComplete || completeMutation.isPending}
      onclick={submit}
    >
      {#if completeMutation.isPending}
        <LoaderCircle class="size-4 animate-spin" />
        {m.settings_agents_connect_connecting()}
      {:else}
        {m.common_actions_connect()}
      {/if}
    </Button>
  </div>
</div>

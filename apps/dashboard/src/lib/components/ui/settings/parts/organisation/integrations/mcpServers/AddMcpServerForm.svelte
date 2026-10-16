<script lang="ts">
  import type { AddMcpServerPayload, AddMcpServerProblem } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { McpConnectorUrlSchema } from "@reintersect/backend/client";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Input, Label } from "@reintersect/ui";
  import { Option, Redacted, Schema } from "effect";

  const FIELD_ID = "mcp-server";
  const ACTION_CLASS =
    "h-8 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80";

  interface Props {
    pending: boolean;
    problem: AddMcpServerProblem | null;
    onsubmit: (payload: AddMcpServerPayload) => void;
    oncancel: () => void;
    onopen: (connectorId: string) => void;
  }

  const { pending, problem, onsubmit, oncancel, onopen }: Props = $props();

  let url = $state("");
  let name = $state("");
  let clientId = $state("");
  let clientSecret = $state("");
  let ownClientToggled = $state<boolean | null>(null);
  let urlInvalid = $state(false);
  let urlInput = $state<HTMLInputElement | null>(null);

  const ownClient = $derived(ownClientToggled ?? problem?._tag === "needsClient");
  const urlErrorId = `${FIELD_ID}-url-error`;

  const staticClientOf = () => {
    const id = clientId.trim();

    if (!ownClient || id.length === 0) return undefined;

    const secret = clientSecret.trim();

    return {
      clientId: id,
      clientSecret: secret.length === 0 ? undefined : Redacted.make(secret),
    };
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    const decoded = Schema.decodeUnknownOption(McpConnectorUrlSchema)(url);

    urlInvalid = Option.isNone(decoded);

    if (Option.isNone(decoded)) {
      urlInput?.focus();
      return;
    }

    const trimmedName = name.trim();

    onsubmit({
      url: decoded.value,
      name: trimmedName.length === 0 ? undefined : trimmedName,
      staticClient: staticClientOf(),
    });
  };
</script>

<form
  class="space-y-4 border-b border-muted-foreground/20 px-4 py-4"
  autocomplete="off"
  novalidate
  onsubmit={submit}
>
  <div>
    <h3 class="text-[13px] font-medium leading-snug">{m.mcp_connectors_add_title()}</h3>
    <p class="mt-0.5 text-pretty text-[13px] leading-snug text-muted-foreground">
      {m.mcp_connectors_add_description()}
    </p>
  </div>

  <div class="space-y-2">
    <Label for="{FIELD_ID}-url">{m.mcp_connectors_add_url_label()}</Label>
    <Input
      id="{FIELD_ID}-url"
      bind:ref={urlInput}
      type="url"
      inputmode="url"
      bind:value={url}
      placeholder={m.mcp_connectors_add_url_placeholder()}
      autocapitalize="none"
      spellcheck={false}
      maxlength={2048}
      aria-invalid={urlInvalid ? "true" : undefined}
      aria-describedby={urlInvalid ? urlErrorId : undefined}
      disabled={pending}
    />
    {#if urlInvalid}
      <p id={urlErrorId} class="text-xs text-destructive">{m.mcp_connectors_add_url_invalid()}</p>
    {/if}
  </div>

  <div class="space-y-2">
    <Label for="{FIELD_ID}-name">{m.common_forms_name()}</Label>
    <Input
      id="{FIELD_ID}-name"
      bind:value={name}
      maxlength={80}
      aria-describedby="{FIELD_ID}-name-hint"
      disabled={pending}
    />
    <p id="{FIELD_ID}-name-hint" class="text-xs text-muted-foreground">
      {m.mcp_connectors_add_name_hint()}
    </p>
  </div>

  <div>
    <button
      type="button"
      class="-ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-expanded={ownClient}
      aria-controls="{FIELD_ID}-own-client"
      onclick={() => (ownClientToggled = !ownClient)}
    >
      <ChevronRight
        class={cn("size-3.5 transition-transform", ownClient && "rotate-90")}
        aria-hidden="true"
      />
      {m.mcp_connectors_add_own_client_toggle()}
    </button>

    {#if ownClient}
      <div id="{FIELD_ID}-own-client" class="mt-3 space-y-4 pl-5">
        <p class="text-xs text-muted-foreground">{m.mcp_connectors_add_own_client_hint()}</p>
        <div class="space-y-2">
          <Label for="{FIELD_ID}-client-id">{m.mcp_connectors_add_client_id_label()}</Label>
          <Input
            id="{FIELD_ID}-client-id"
            bind:value={clientId}
            maxlength={512}
            autocapitalize="none"
            spellcheck={false}
            class="font-mono"
            disabled={pending}
          />
        </div>
        <div class="space-y-2">
          <Label for="{FIELD_ID}-client-secret">{m.mcp_connectors_add_client_secret_label()}</Label>
          <Input
            id="{FIELD_ID}-client-secret"
            type="password"
            bind:value={clientSecret}
            maxlength={4096}
            autocomplete="new-password"
            aria-describedby="{FIELD_ID}-client-secret-hint"
            disabled={pending}
          />
          <p id="{FIELD_ID}-client-secret-hint" class="text-xs text-muted-foreground">
            {m.mcp_connectors_add_client_secret_hint()}
          </p>
        </div>
      </div>
    {/if}
  </div>

  {#if problem !== null}
    <p class="text-pretty text-[13px] text-destructive" role="alert">
      {problem.line}
      {#if problem._tag === "duplicate"}
        <button
          type="button"
          class="ml-1 font-medium text-foreground underline underline-offset-2"
          onclick={() => onopen(problem.connectorId)}
        >
          {m.mcp_connectors_add_duplicate_open()}
        </button>
      {/if}
    </p>
  {/if}

  <div class="flex flex-wrap items-center justify-end gap-2">
    <Button
      type="button"
      variant="ghost"
      size="sm"
      class="h-8 rounded-full px-3 text-[13px]"
      disabled={pending}
      onclick={oncancel}
    >
      {m.common_actions_cancel()}
    </Button>
    <Button type="submit" size="sm" class={ACTION_CLASS} disabled={pending}>
      {#if pending}
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
      {/if}
      {m.mcp_connectors_add_submit()}
    </Button>
  </div>
</form>

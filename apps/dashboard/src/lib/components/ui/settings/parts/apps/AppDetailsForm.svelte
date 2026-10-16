<script lang="ts">
  import type { AppDetail } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import Link2 from "@lucide/svelte/icons/link-2";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Lock from "@lucide/svelte/icons/lock";
  import { isReservedAppName } from "@reintersect/backend/client";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Label, Textarea } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Data, Effect, Equal } from "effect";
  import { untrack } from "svelte";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import { isHttpsUrl } from "./appInputs";
  import ChoiceCards from "./ChoiceCards.svelte";

  type Distribution = "private" | "link";

  type DetailsFields = readonly [string, string, string, Distribution];

  const MANIFEST_OWNED_CLASS = "read-only:bg-muted/50 read-only:text-muted-foreground";

  const DISTRIBUTION_OPTIONS = [
    {
      value: "private" as const,
      icon: Lock,
      title: m.apps_distribution_private(),
      description: m.apps_general_distribution_private_description(),
    },
    {
      value: "link" as const,
      icon: Link2,
      title: m.apps_distribution_link(),
      description: m.apps_general_distribution_link_description(),
    },
  ];

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  let name = $state(untrack(() => app.name));
  let description = $state(untrack(() => app.description ?? ""));
  let endpointUrl = $state(untrack(() => app.endpointUrl ?? ""));
  let distribution = $state<Distribution>(
    untrack(() => (app.distribution === "Link" ? "link" : "private")),
  );
  let invalid = $state<string | null>(null);
  let savedFields = $state.raw<DetailsFields>();

  const selfHosted = $derived(app.hosting === "SelfHosted");
  const readOnly = $derived(app.archivedAt !== null);
  const manifestOwned = $derived(app.versions.length > 0);
  const ownedHint = $derived(manifestOwned ? "app-manifest-owned-hint" : undefined);
  const fields = $derived(Data.tuple(name, description, endpointUrl, distribution));
  const saved = $derived(savedFields !== undefined && Equal.equals(savedFields, fields));

  const update = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* AppsRPCClient;

        return yield* client.UpdateApp({
          appId: app.id,
          distribution,
          ...(manifestOwned
            ? {}
            : { name: name.trim(), description: description.trim() ? description.trim() : null }),
          ...(selfHosted && !manifestOwned
            ? { endpointUrl: endpointUrl.trim() ? endpointUrl.trim() : null }
            : {}),
        });
      }),
      onSuccess: () => {
        savedFields = fields;
      },
    }),
  );

  const failure = $derived(
    update.isError ? appsFailureLine(update.error, m.apps_general_save_failed()) : null,
  );

  const fieldsProblem = () => {
    if (manifestOwned) return null;
    if (!name.trim()) return m.apps_create_name_required();
    if (isReservedAppName(name)) return m.apps_create_name_reserved();
    if (selfHosted && endpointUrl.trim() && !isHttpsUrl(endpointUrl.trim())) {
      return m.apps_create_endpoint_invalid();
    }

    return null;
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    invalid = fieldsProblem();

    if (invalid === null) update.mutate(undefined);
  };
</script>

<form
  class="space-y-5 rounded-xl border border-muted-foreground/20 px-4 py-5 sm:px-5"
  onsubmit={submit}
  novalidate
>
  <div class="space-y-2">
    <div class="space-y-5">
      <div class="space-y-2">
        <Label for="app-name">{m.apps_create_name_label()}</Label>
        <Input
          id="app-name"
          bind:value={() => (manifestOwned ? app.name : name), (next) => (name = next)}
          maxlength={80}
          class={MANIFEST_OWNED_CLASS}
          readonly={manifestOwned}
          aria-describedby={ownedHint}
          disabled={readOnly || update.isPending}
        />
      </div>

      <div class="space-y-2">
        <Label for="app-description">{m.apps_create_description_label()}</Label>
        <Textarea
          id="app-description"
          bind:value={
            () => (manifestOwned ? (app.description ?? "") : description),
            (next) => (description = next)
          }
          maxlength={500}
          rows={2}
          class={MANIFEST_OWNED_CLASS}
          readonly={manifestOwned}
          aria-describedby={ownedHint}
          disabled={readOnly || update.isPending}
        />
      </div>

      {#if selfHosted}
        <div class="space-y-2">
          <Label for="app-endpoint">{m.apps_create_endpoint_label()}</Label>
          <Input
            id="app-endpoint"
            type="url"
            inputmode="url"
            bind:value={
              () => (manifestOwned ? (app.endpointUrl ?? "") : endpointUrl),
              (next) => (endpointUrl = next)
            }
            placeholder="https://example.com/api/reintersect"
            autocapitalize="none"
            spellcheck={false}
            class={MANIFEST_OWNED_CLASS}
            readonly={manifestOwned}
            aria-describedby={ownedHint ?? "app-endpoint-hint"}
            disabled={readOnly || update.isPending}
          />
          {#if !manifestOwned}
            <p id="app-endpoint-hint" class="text-xs text-muted-foreground">
              {m.apps_general_endpoint_hint()}
            </p>
          {/if}
        </div>
      {/if}
    </div>

    {#if manifestOwned}
      <p id="app-manifest-owned-hint" class="text-xs text-muted-foreground">
        {m.apps_general_manifest_owned_hint()}
      </p>
    {/if}
  </div>

  <ChoiceCards
    legend={m.apps_general_distribution_label()}
    name="app-distribution"
    options={DISTRIBUTION_OPTIONS}
    bind:value={distribution}
    disabled={readOnly || update.isPending}
  />

  {#if invalid ?? failure}
    <p class="text-sm text-destructive" role="alert">{invalid ?? failure}</p>
  {/if}

  {#if !readOnly}
    <div class="flex justify-end">
      <Button type="submit" class="h-8 rounded-full px-3 text-[13px]" disabled={update.isPending}>
        {#if update.isPending}
          <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
          {m.apps_general_save()}
        {:else if saved}
          <Check class="size-3.5" aria-hidden="true" />
          {m.apps_general_saved()}
        {:else}
          {m.apps_general_save()}
        {/if}
      </Button>
    </div>
  {/if}
</form>

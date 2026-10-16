<script lang="ts">
  import type { AppDetail, AppDomain } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, Input } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { AppsRPCClient, eq } from "$lib/effect";
  import AppDomainRow from "./AppDomainRow.svelte";
  import { appsFailureLine } from "./appFailures";
  import { isValidDomain } from "./appInputs";

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  let draft = $state("");
  let invalid = $state<string | null>(null);
  let removing = $state<AppDomain | null>(null);

  const readOnly = $derived(app.archivedAt !== null);

  const add = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (domain: string) {
        const client = yield* AppsRPCClient;

        return yield* client.AddAppDomain({ appId: app.id, domain });
      }),
      onSuccess: () => {
        draft = "";
      },
    }),
  );

  const remove = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (domainId: string) {
        const client = yield* AppsRPCClient;

        return yield* client.RemoveAppDomain({ appId: app.id, domainId });
      }),
      onSuccess: () => {
        removing = null;
      },
    }),
  );

  const addFailure = $derived(
    add.isError ? appsFailureLine(add.error, m.apps_domains_add_failed()) : null,
  );
  const removeFailure = $derived(
    remove.isError ? appsFailureLine(remove.error, m.apps_domains_remove_failed()) : null,
  );

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    const domain = draft.trim().toLowerCase();

    invalid = isValidDomain(domain) ? null : m.apps_domains_invalid();

    if (invalid === null) add.mutate(domain);
  };
</script>

{#if !readOnly}
  <form class="mb-4 flex flex-wrap items-start gap-2" onsubmit={submit} novalidate>
    <Input
      bind:value={draft}
      placeholder={m.apps_domains_placeholder()}
      aria-label={m.apps_domains_input_label()}
      aria-invalid={invalid !== null}
      autocapitalize="none"
      spellcheck={false}
      class="h-8 min-w-0 flex-1 basis-60 font-mono text-[13px]"
      disabled={add.isPending}
    />
    <Button
      type="submit"
      class="h-8 shrink-0 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
      disabled={add.isPending || draft.trim() === ""}
    >
      {#if add.isPending}
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
      {/if}
      {m.apps_domains_add()}
    </Button>
    {#if invalid ?? addFailure}
      <p class="w-full text-sm text-destructive" role="alert">{invalid ?? addFailure}</p>
    {/if}
  </form>
{/if}

{#if app.domains.length === 0}
  <div class="rounded-xl border border-muted-foreground/20 px-5 py-8 text-center">
    <h2 class="text-sm font-medium">{m.apps_domains_empty_title()}</h2>
    <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
      {m.apps_domains_empty_description()}
    </p>
  </div>
{:else}
  <ul
    class="divide-y divide-muted-foreground/20 overflow-hidden rounded-xl border border-muted-foreground/20"
  >
    {#each app.domains as domain (domain.id)}
      <AppDomainRow
        appId={app.id}
        {domain}
        {readOnly}
        onRemove={(target) => {
          remove.reset();
          removing = target;
        }}
      />
    {/each}
  </ul>
{/if}

<AlertDialog.Root
  open={removing !== null}
  onOpenChange={(open) => {
    if (open || remove.isPending) return;

    removing = null;
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {m.apps_domains_remove_title({ domain: removing?.domain ?? "" })}
      </AlertDialog.Title>
      <AlertDialog.Description>{m.apps_domains_remove_description()}</AlertDialog.Description>
    </AlertDialog.Header>
    {#if removeFailure}
      <p class="text-sm text-destructive" role="alert">{removeFailure}</p>
    {/if}
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={remove.isPending}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <Button
        variant="destructive"
        disabled={remove.isPending}
        onclick={() => {
          if (removing) remove.mutate(removing.id);
        }}
      >
        {#if remove.isPending}
          <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
        {/if}
        {m.apps_domains_remove_confirm()}
      </Button>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

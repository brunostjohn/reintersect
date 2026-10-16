<script lang="ts">
  import type { AppDetail } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Array, Effect } from "effect";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import { isAllowedRedirectUri } from "./appInputs";

  const REDIRECT_URIS_MAX = 10;

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  let draft = $state("");
  let invalid = $state<string | null>(null);

  const readOnly = $derived(app.archivedAt !== null);
  const atLimit = $derived(app.redirectUris.length >= REDIRECT_URIS_MAX);

  const save = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (redirectUris: ReadonlyArray<string>) {
        const client = yield* AppsRPCClient;

        return yield* client.SetAppRedirectUris({ appId: app.id, redirectUris });
      }),
      onSuccess: () => {
        draft = "";
      },
    }),
  );

  const failure = $derived(
    save.isError ? appsFailureLine(save.error, m.apps_redirect_uris_save_failed()) : null,
  );

  const add = (event: SubmitEvent) => {
    event.preventDefault();

    const uri = draft.trim();

    invalid = isAllowedRedirectUri(uri) ? null : m.apps_redirect_uris_invalid();

    if (invalid === null) save.mutate(Array.dedupe([...app.redirectUris, uri]));
  };

  const remove = (uri: string) => {
    save.mutate(Array.filter(app.redirectUris, (existing) => existing !== uri));
  };
</script>

<IntegrationSection
  title={m.apps_redirect_uris_title()}
  description={m.apps_redirect_uris_description()}
>
  {#if app.redirectUris.length === 0}
    <p class="px-4 py-4 text-[13px] text-muted-foreground">{m.apps_redirect_uris_empty()}</p>
  {:else}
    <ul class="divide-y divide-muted-foreground/20">
      {#each app.redirectUris as uri (uri)}
        <li class="flex items-center gap-3 px-4 py-2.5">
          <code class="min-w-0 flex-1 truncate font-mono text-[13px]">{uri}</code>
          {#if !readOnly}
            <Button
              size="icon"
              variant="ghost"
              class="size-8 shrink-0"
              aria-label={m.apps_redirect_uris_remove({ uri })}
              disabled={save.isPending}
              onclick={() => remove(uri)}
            >
              <Trash class="size-3.5" aria-hidden="true" />
            </Button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if !readOnly}
    <form
      class="flex flex-wrap items-start gap-2 border-t border-muted-foreground/20 px-4 py-3"
      onsubmit={add}
      novalidate
    >
      <Input
        bind:value={draft}
        type="url"
        inputmode="url"
        placeholder="https://example.com/oauth/callback"
        aria-label={m.apps_redirect_uris_input_label()}
        aria-invalid={invalid !== null}
        autocapitalize="none"
        spellcheck={false}
        class="h-8 min-w-0 flex-1 basis-60 font-mono text-[13px]"
        disabled={atLimit || save.isPending}
      />
      <Button
        type="submit"
        variant="outline"
        class="h-8 shrink-0 rounded-full px-3 text-[13px]"
        disabled={atLimit || save.isPending || draft.trim() === ""}
      >
        {#if save.isPending}
          <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
        {/if}
        {m.common_actions_add()}
      </Button>
      {#if atLimit}
        <p class="w-full text-xs text-muted-foreground">
          {m.apps_redirect_uris_limit({ limit: REDIRECT_URIS_MAX })}
        </p>
      {/if}
      {#if invalid ?? failure}
        <p class="w-full text-sm text-destructive" role="alert">{invalid ?? failure}</p>
      {/if}
    </form>
  {/if}
</IntegrationSection>

<script lang="ts">
  import type { AppDetail } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { AppsRPCClient, eq } from "$lib/effect";
  import AppGithubTrustDialog from "./AppGithubTrustDialog.svelte";
  import { appsFailureLine } from "./appFailures";
  import { shortRef } from "./appLabels";

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  let adding = $state(false);

  const readOnly = $derived(app.archivedAt !== null);

  const remove = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (trustId: string) {
        const client = yield* AppsRPCClient;

        return yield* client.RemoveAppGithubTrust({ appId: app.id, trustId });
      }),
    }),
  );

  const removeFailure = $derived(
    remove.isError ? appsFailureLine(remove.error, m.apps_github_remove_failed()) : null,
  );

  const scopeLine = (trust: AppDetail["githubTrusts"][number]) => {
    if (trust.ref != null && trust.environment != null) {
      return m.apps_github_scope_ref_and_environment({
        ref: shortRef(trust.ref),
        environment: trust.environment,
      });
    }
    if (trust.ref != null) return m.apps_github_scope_ref({ ref: shortRef(trust.ref) });
    if (trust.environment != null) {
      return m.apps_github_scope_environment({ environment: trust.environment });
    }

    return m.apps_github_scope_any();
  };
</script>

<IntegrationSection title={m.apps_github_title()} description={m.apps_github_description()}>
  {#snippet aside()}
    {#if !readOnly}
      <Button
        variant="outline"
        class="h-8 rounded-full px-3 text-[13px]"
        onclick={() => (adding = true)}
      >
        <Plus class="size-3.5" aria-hidden="true" />
        {m.apps_github_add()}
      </Button>
    {/if}
  {/snippet}

  {#if app.githubTrusts.length === 0}
    <p class="px-4 py-4 text-[13px] text-muted-foreground">{m.apps_github_empty()}</p>
  {:else}
    <ul class="divide-y divide-muted-foreground/20">
      {#each app.githubTrusts as trust (trust.id)}
        <li class="flex items-center gap-3 px-4 py-3">
          <GithubIcon class="size-4 shrink-0 text-muted-foreground" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-mono text-[13px] font-medium">{trust.repository}</p>
            <p class="mt-0.5 truncate text-xs text-muted-foreground">{scopeLine(trust)}</p>
          </div>
          {#if !readOnly}
            <Button
              size="icon"
              variant="ghost"
              class="size-8 shrink-0"
              aria-label={m.apps_github_remove_label({ repository: trust.repository })}
              disabled={remove.isPending}
              onclick={() => remove.mutate(trust.id)}
            >
              {#if remove.isPending && remove.variables === trust.id}
                <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
              {:else}
                <Trash class="size-3.5" aria-hidden="true" />
              {/if}
            </Button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if removeFailure}
    <p class="border-t border-muted-foreground/20 px-4 py-3 text-sm text-destructive" role="alert">
      {removeFailure}
    </p>
  {/if}
</IntegrationSection>

{#if adding}
  <AppGithubTrustDialog appId={app.id} onClose={() => (adding = false)} />
{/if}

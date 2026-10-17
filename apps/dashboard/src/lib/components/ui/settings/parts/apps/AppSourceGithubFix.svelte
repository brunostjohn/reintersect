<script module lang="ts">
  const LINK_CLASS =
    "inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 transition-colors hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";
</script>

<script lang="ts">
  import type { AppSourceGithubUnavailable } from "./types";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import { integrationCompletePath } from "$lib/components/onboarding/integrations/useIntegrationConnect.svelte";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { eq, IntegrationsRPCClient } from "$lib/effect";
  import { GITHUB_FIX_LABELS } from "./appSourceLabels";

  interface Props {
    target: AppSourceGithubUnavailable;
    canConnect: boolean;
    look: "link" | "button";
    retrying: boolean;
    onRetry: () => void;
    onFixStarted: () => void;
  }

  const { target, canConnect, look, retrying, onRetry, onFixStarted }: Props = $props();

  let connectTab = $state.raw<Window | null>(null);

  const connect = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (returnTo: string) {
        const client = yield* IntegrationsRPCClient;

        return yield* client.BeginWorkspaceIntegration({ provider: "Github", returnTo });
      }),
      onSuccess: ({ authorizeUrl }: { readonly authorizeUrl: string }) => {
        if (connectTab === null) {
          window.location.assign(authorizeUrl);
          return;
        }

        connectTab.location.href = authorizeUrl;
      },
      onError: () => {
        connectTab?.close();
        toast.error(m.apps_github_connect_failed());
      },
    }),
  );

  const startConnect = () => {
    const tab = window.open("", "_blank");

    if (tab !== null) tab.opener = null;

    connectTab = tab;
    onFixStarted();
    connect.mutate(
      tab === null ? `${page.url.pathname}${page.url.search}` : integrationCompletePath("Github"),
    );
  };
</script>

{#if target.url !== null}
  {#if look === "link"}
    <a
      href={target.url}
      target="_blank"
      rel="noopener noreferrer"
      class={LINK_CLASS}
      onclick={onFixStarted}
    >
      {GITHUB_FIX_LABELS[target.reason]()}
      <ExternalLink class="size-3 shrink-0" aria-hidden="true" />
    </a>
  {:else}
    <Button
      variant="outline"
      size="sm"
      href={target.url}
      target="_blank"
      rel="noopener noreferrer"
      onclick={onFixStarted}
    >
      <ExternalLink aria-hidden="true" />
      {GITHUB_FIX_LABELS[target.reason]()}
    </Button>
  {/if}
{:else if target.reason === "not-connected" && canConnect}
  {#if look === "link"}
    <button type="button" class={LINK_CLASS} disabled={connect.isPending} onclick={startConnect}>
      {m.common_actions_connect_github()}
    </button>
  {:else}
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={connect.isPending}
      onclick={startConnect}
    >
      {#if connect.isPending}
        <LoaderCircle class="animate-spin" aria-hidden="true" />
      {:else}
        <GithubIcon />
      {/if}
      {m.common_actions_connect_github()}
    </Button>
  {/if}
{:else if target.reason === "unavailable"}
  {#if look === "link"}
    <button type="button" class={LINK_CLASS} disabled={retrying} onclick={onRetry}>
      {m.common_actions_try_again()}
    </button>
  {:else}
    <Button type="button" variant="outline" size="sm" disabled={retrying} onclick={onRetry}>
      <RefreshCw aria-hidden="true" class={retrying ? "animate-spin" : undefined} />
      {m.common_actions_try_again()}
    </Button>
  {/if}
{/if}

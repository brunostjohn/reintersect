<script lang="ts">
  import type { ViewerGateOutcome, ViewGate } from "./types";
  import Archive from "@lucide/svelte/icons/archive";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import ChatPeerGlyph from "./ChatPeerGlyph.svelte";
  import ConnectPeerLogo from "./ConnectPeerLogo.svelte";
  import ViewerError from "./ViewerError.svelte";
  import { viewerGateCopy, viewerGateState } from "./viewerGate";

  interface Props {
    gate: ViewGate | undefined;
    outcome: ViewerGateOutcome;
    signInHref: string;
    appHref: string;
    loadFailed?: boolean;
    onRetry: () => void;
  }

  const { gate, outcome, signInHref, appHref, loadFailed = false, onRetry }: Props = $props();

  const titleId = $props.id();
</script>

{#if gate}
  {@const copy = viewerGateCopy({ gate, outcome })}
  <section
    class="mx-auto flex w-full max-w-sm flex-col items-center py-12 text-center sm:py-16"
    aria-labelledby={titleId}
    data-testid="connect-viewer-gate"
    data-gate-state={viewerGateState({ gate, outcome })}
  >
    <ConnectPeerLogo
      id={gate.hostWorkspaceName}
      name={gate.hostWorkspaceName}
      avatarUrl={gate.hostWorkspaceLogoUrl}
      class="size-11"
      fallbackClass="text-sm"
    />
    <h1 id={titleId} class="mt-5 text-balance text-xl font-semibold tracking-tight">
      {copy.title}
    </h1>
    <p class="mt-2 text-pretty text-sm text-muted-foreground">{copy.body}</p>

    {#if gate.state === "ended"}
      <p
        class="mt-5 flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-left text-[13px] text-muted-foreground"
        role="status"
        data-testid="connect-viewer-gate-ended"
      >
        <Archive class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {m.connect_viewer_gate_ended()}
      </p>
    {/if}

    {#if copy.action !== null}
      <Button
        href={signInHref}
        rel="nofollow"
        data-sveltekit-reload
        class="mt-6 w-full bg-brand-600 text-white hover:bg-brand-700 sm:w-auto"
        data-testid="connect-viewer-gate-sign-in"
      >
        <ChatPeerGlyph provider={gate.provider} class="size-4" />
        {copy.action}
      </Button>
    {/if}

    <p class="mt-6 text-[13px] text-muted-foreground">
      {m.connect_viewer_gate_host_prompt({ host: gate.hostWorkspaceName })}
      <a
        href={appHref}
        class="rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="connect-viewer-gate-open-app"
      >
        {m.connect_viewer_gate_open_app()}
      </a>
    </p>
  </section>
{:else if loadFailed}
  <ViewerError line={m.connect_viewer_load_failed()} {onRetry} />
{:else}
  <section
    class="mx-auto flex w-full max-w-sm flex-col items-center py-12 sm:py-16"
    aria-busy="true"
    data-testid="connect-viewer-gate-loading"
  >
    <Skeleton class="size-11 rounded-[20%]" />
    <Skeleton class="mt-5 h-6 w-4/5" />
    <Skeleton class="mt-3 h-4 w-full" />
    <Skeleton class="mt-1.5 h-4 w-3/5" />
    <Skeleton class="mt-6 h-10 w-full rounded-md sm:w-44" />
  </section>
{/if}

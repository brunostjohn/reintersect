<script lang="ts">
  import type { ViewCircle } from "@reintersect/connect-svelte/types";
  import type { ConversionMethod, ViewerStartFailure } from "./types";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Mail from "@lucide/svelte/icons/mail";
  import ViewerError from "@reintersect/connect-svelte/components/ViewerError";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { Google } from "$lib/components/icons";

  interface Props {
    circle: ViewCircle | undefined;
    failed: boolean;
    pending: boolean;
    failure: ViewerStartFailure | undefined;
    backHref: string;
    onRetry: () => void;
    onStart: (method: ConversionMethod) => void;
  }

  const { circle, failed, pending, failure, backHref, onRetry, onStart }: Props = $props();

  let chosen = $state<ConversionMethod>("google");

  const ended = $derived(
    failure === "ended" || circle?.status === "disconnected" || circle?.status === "revoked",
  );

  const begin = (method: ConversionMethod) => {
    chosen = method;
    onStart(method);
  };
</script>

{#snippet actionIcon(action: ConversionMethod)}
  {#if pending && chosen === action}
    <LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
  {:else if action === "google"}
    <Google class="size-4" aria-hidden="true" />
  {:else}
    <Mail aria-hidden="true" />
  {/if}
{/snippet}

<section class="flex flex-col gap-8" data-testid="connect-conversion-start">
  <a
    href={backHref}
    class="inline-flex w-fit items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
  >
    <ArrowLeft class="size-3.5" aria-hidden="true" />
    {m.connect_viewer_back_to_conversations()}
  </a>

  {#if circle}
    <div class="flex flex-col gap-3">
      <h1 class="text-balance text-xl font-semibold tracking-tight">
        {m.connect_viewer_start_title({ workspace: circle.hostWorkspaceName })}
      </h1>
      <p class="max-w-prose text-pretty text-sm text-muted-foreground">
        {m.connect_viewer_start_body({ circle: circle.circleName })}
      </p>
    </div>
  {:else if failed}
    <ViewerError line={m.connect_viewer_load_failed()} {onRetry} />
  {:else}
    <div class="flex flex-col gap-3" aria-hidden="true">
      <Skeleton class="h-6 w-4/5" />
      <Skeleton class="h-4 w-full" />
      <Skeleton class="h-4 w-2/3" />
    </div>
  {/if}

  {#if ended}
    <p
      class="text-[13px] text-muted-foreground"
      role="status"
      data-testid="connect-conversion-ended"
    >
      {m.connect_viewer_start_ended()}
    </p>
  {:else}
    <div class="flex flex-col gap-3">
      <div class="flex flex-col gap-3 sm:max-w-sm">
        <Button
          class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
          disabled={pending}
          onclick={() => begin("google")}
          data-testid="connect-conversion-google"
        >
          {@render actionIcon("google")}
          {m.connect_viewer_start_google()}
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onclick={() => begin("email")}
          data-testid="connect-conversion-email"
        >
          {@render actionIcon("email")}
          {m.connect_viewer_start_email()}
        </Button>
      </div>
      <p class="text-[13px] text-muted-foreground">
        <button
          type="button"
          class="text-left underline underline-offset-4 hover:text-foreground disabled:opacity-60"
          disabled={pending}
          onclick={() => begin("existing")}
          data-testid="connect-conversion-sign-in"
        >
          {m.connect_viewer_start_existing()}
        </button>
      </p>
      {#if failure === "rate_limited"}
        <p class="text-[13px] text-muted-foreground" role="alert">
          {m.connect_viewer_start_rate_limited()}
        </p>
      {:else if failure === "failed"}
        <p class="text-[13px] text-muted-foreground" role="alert">
          {m.connect_viewer_start_failed()}
        </p>
      {/if}
    </div>
  {/if}
</section>

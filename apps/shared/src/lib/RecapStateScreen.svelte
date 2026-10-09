<script lang="ts">
  import type { SharedErrorView } from "$lib/errorCopy";
  import type { RecapProcessingStatus } from "$lib/recapEvents";
  import { m } from "@reintersect/copy/messages";
  import GuestRecapFrame from "@reintersect/recap-svelte/components/GuestRecapFrame";
  import Button from "@reintersect/ui/components/Button";
  import ErrorMark from "$lib/ErrorMark.svelte";
  import { sharedErrorCopy } from "$lib/errorCopy";
  import RecapWritingSteps from "$lib/RecapWritingSteps.svelte";

  const RETRY_VIEWS = new Set<SharedErrorView>(["failed", "unexpected"]);

  const STATUS_CODE_VIEWS = new Set<SharedErrorView>(["missing", "failed", "unexpected"]);

  interface Props {
    view: SharedErrorView;
    processing: RecapProcessingStatus | null;
    lost: boolean;
    status: number;
    retryHref: string;
    copy?: ReturnType<typeof sharedErrorCopy>;
  }

  const { view, processing, lost, status, retryHref, copy }: Props = $props();

  let aligned = $state(false);

  const text = $derived(copy ?? sharedErrorCopy(view));
  const writing = $derived(view === "notReady");
  const showsRetry = $derived(RETRY_VIEWS.has(view) || (writing && lost));

  const align = () => {
    aligned = true;
  };
</script>

<GuestRecapFrame>
  <div class="mx-auto flex w-full max-w-screen-xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
    <section
      class="my-auto flex w-full max-w-2xl flex-col items-start py-16 sm:py-24"
      aria-labelledby="shared-error-title"
    >
      <ErrorMark {view} status={processing} {aligned} />
      <h1
        id="shared-error-title"
        class="mt-10 text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-foreground [text-wrap:balance] sm:mt-12 sm:text-5xl sm:leading-[1.04]"
      >
        {text.title}
      </h1>
      <p
        class="mt-4 max-w-[46ch] text-base leading-relaxed text-muted-foreground [text-wrap:pretty] sm:mt-5 sm:text-lg"
      >
        {text.hint}
      </p>

      {#if writing}
        <div class="mt-8 sm:mt-10">
          <RecapWritingSteps status={processing} />
        </div>
      {/if}

      {#if showsRetry}
        <div class="mt-8 flex flex-col items-start gap-4">
          {#if writing}
            <p class="text-sm text-muted-foreground [text-wrap:pretty]">
              {m.calls_recap_share_events_lost()}
            </p>
          {/if}
          <Button
            href={retryHref}
            data-sveltekit-reload=""
            class="bg-brand-600 text-white hover:bg-brand-700"
            onpointerenter={align}
            onfocus={align}
          >
            {m.common_actions_try_again()}
          </Button>
        </div>
      {/if}

      {#if STATUS_CODE_VIEWS.has(view)}
        <p class="mt-12 text-[13px] font-medium tabular-nums text-muted-foreground">
          {m.calls_recap_share_error_status({ status })}
        </p>
      {/if}
    </section>
  </div>
</GuestRecapFrame>

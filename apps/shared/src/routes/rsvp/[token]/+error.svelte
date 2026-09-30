<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import GuestRecapFrame from "@reintersect/recap-svelte/components/GuestRecapFrame";
  import Button from "@reintersect/ui/components/Button";
  import { MetaTags } from "svelte-meta-tags";
  import { page } from "$app/state";
  import { SHARED_ROBOTS } from "$lib/constants";
  import ErrorMark from "$lib/ErrorMark.svelte";
  import { sharedErrorState } from "$lib/errorCopy";

  let aligned = $state(false);

  const view = $derived(sharedErrorState(page.status, page.error?.kind));
  const copy = $derived.by(() => {
    if (view === "missing") {
      return { title: m.calls_rsvp_missing_title(), hint: m.calls_rsvp_missing_hint() };
    }
    if (view === "unexpected") {
      return {
        title: m.calls_recap_share_unexpected_title(),
        hint: m.calls_recap_share_unexpected_hint(),
      };
    }

    return { title: m.calls_rsvp_failed_title(), hint: m.calls_rsvp_failed_hint() };
  });
  const retryHref = $derived(`${page.url.pathname}${page.url.search}`);

  const align = () => {
    aligned = true;
  };
</script>

<MetaTags
  title={m.calls_rsvp_page_title({ title: copy.title })}
  description={copy.hint}
  robots={SHARED_ROBOTS}
/>

<GuestRecapFrame>
  <div class="mx-auto flex w-full max-w-screen-xl flex-1 flex-col px-4 sm:px-6 lg:px-8">
    <section
      class="my-auto flex w-full max-w-2xl flex-col items-start py-16 sm:py-24"
      aria-labelledby="rsvp-error-title"
    >
      <ErrorMark view={view === "notReady" ? "failed" : view} status={null} {aligned} />
      <h1
        id="rsvp-error-title"
        class="mt-10 text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-foreground [text-wrap:balance] sm:mt-12 sm:text-5xl sm:leading-[1.04]"
      >
        {copy.title}
      </h1>
      <p
        class="mt-4 max-w-[46ch] text-base leading-relaxed text-muted-foreground [text-wrap:pretty] sm:mt-5 sm:text-lg"
      >
        {copy.hint}
      </p>

      {#if view !== "missing"}
        <Button
          href={retryHref}
          data-sveltekit-reload=""
          class="mt-8 bg-brand-600 text-white hover:bg-brand-700"
          onpointerenter={align}
          onfocus={align}
        >
          {m.common_actions_try_again()}
        </Button>
      {/if}

      <p class="mt-12 text-[13px] font-medium tabular-nums text-muted-foreground">
        {m.calls_recap_share_error_status({ status: page.status })}
      </p>
    </section>
  </div>
</GuestRecapFrame>

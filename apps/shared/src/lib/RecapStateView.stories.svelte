<script module lang="ts">
  import type { SharedErrorState, SharedErrorView } from "$lib/errorCopy";
  import type { RecapProcessingStatus } from "$lib/recapEvents";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import RecapStateScreen from "./RecapStateScreen.svelte";
  import RecapStateView from "./RecapStateView.svelte";

  const SHARE_ORIGIN = "https://shared.reintersect.com";

  const RECAP_PATH = "/call/Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  interface ScreenState {
    readonly view: SharedErrorView;
    readonly status: number;
    readonly processing?: RecapProcessingStatus;
    readonly lost?: boolean;
  }

  interface PageState {
    readonly kind: SharedErrorState;
    readonly status: number;
  }

  const pageClient = new QueryClient({ defaultOptions: { queries: { enabled: false } } });

  const { Story } = defineMeta({
    title: "Share/Recap states",
    component: RecapStateScreen,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

{#snippet screen({ view, status, processing, lost = false }: ScreenState)}
  <div class="fixed inset-0 flex flex-col">
    <RecapStateScreen
      {view}
      {status}
      processing={processing ?? null}
      {lost}
      retryHref={RECAP_PATH}
    />
  </div>
{/snippet}

{#snippet throughPage({ kind, status }: PageState)}
  <QueryClientProvider client={pageClient}>
    <div class="fixed inset-0 flex flex-col">
      <RecapStateView
        {kind}
        {status}
        token={undefined}
        origin={SHARE_ORIGIN}
        path={RECAP_PATH}
        search=""
      />
    </div>
  </QueryClientProvider>
{/snippet}

<Story name="Missing" asChild>{@render screen({ view: "missing", status: 404 })}</Story>

<Story name="Expired link" asChild>{@render screen({ view: "missing", status: 404 })}</Story>

<Story name="Still being written" asChild>
  {@render screen({ view: "notReady", status: 503 })}
</Story>

<Story name="Still being written, transcribing" asChild>
  {@render screen({ view: "notReady", status: 503, processing: "transcribing" })}
</Story>

<Story name="Still being written, summarizing" asChild>
  {@render screen({ view: "notReady", status: 503, processing: "summarizing" })}
</Story>

<Story name="Still being written, opening" asChild>
  {@render screen({ view: "notReady", status: 503, processing: "ready" })}
</Story>

<Story name="Still being written, connection lost" asChild>
  {@render screen({ view: "notReady", status: 503, processing: "summarizing", lost: true })}
</Story>

<Story name="Failed" asChild>{@render screen({ view: "failed", status: 503 })}</Story>

<Story name="Write failed" asChild>
  {@render screen({ view: "writeFailed", status: 503, processing: "failed" })}
</Story>

<Story name="Skipped" asChild>
  {@render screen({ view: "skipped", status: 503, processing: "skipped" })}
</Story>

<Story name="Unexpected" asChild>{@render screen({ view: "unexpected", status: 500 })}</Story>

<Story name="Light mode, missing" asChild parameters={LIGHT}>
  {@render screen({ view: "missing", status: 404 })}
</Story>

<Story name="Light mode, still being written" asChild parameters={LIGHT}>
  {@render screen({ view: "notReady", status: 503, processing: "summarizing" })}
</Story>

<Story name="Phone, missing" asChild globals={PHONE}>
  {@render screen({ view: "missing", status: 404 })}
</Story>

<Story name="Phone, still being written" asChild globals={PHONE}>
  {@render screen({ view: "notReady", status: 503, processing: "summarizing" })}
</Story>

<Story name="Phone, failed" asChild globals={PHONE}>
  {@render screen({ view: "failed", status: 503 })}
</Story>

<Story name="Page, missing" asChild>{@render throughPage({ kind: "missing", status: 404 })}</Story>

<Story name="Page, still being written" asChild>
  {@render throughPage({ kind: "notReady", status: 503 })}
</Story>

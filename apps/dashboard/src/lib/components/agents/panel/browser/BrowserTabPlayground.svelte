<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { BrowserTabRow, CodingPreviewRow } from "./types.ts";
  import { cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import BrowserTab from "./BrowserTab.svelte";
  import { writePreviewHistory } from "./previewHistoryStorage";

  type Scenario =
    | "loading"
    | "failed"
    | "empty"
    | "choose"
    | "live"
    | "history"
    | "waiting"
    | "idle"
    | "gone";

  interface Props {
    scenario?: Scenario;
    phone?: boolean;
  }

  const { scenario = "live", phone = false }: Props = $props();

  const CONVERSATION_ID = "conversation-story";

  const ROW_STATES = {
    live: { preview: "Active", sandbox: "Running" },
    waiting: { preview: "WaitingForServer", sandbox: "Running" },
    idle: { preview: "Active", sandbox: "Stopped" },
  } as const;

  const NAMES = [
    { id: "preview-storefront", name: "Storefront", port: 5173 },
    { id: "preview-docs", name: "Docs", port: 4000 },
    { id: "preview-api", name: null, port: 8787 },
  ];

  const initial = untrack(() => scenario);
  const rowState = ROW_STATES[initial === "waiting" || initial === "idle" ? initial : "live"];

  const previews = NAMES.map(({ id, name, port }) => ({
    id,
    name,
    port,
    sandboxId: "sandbox-story",
    hostname: `${port}-main-acme-clx123abc456.previews.reintersect.com`,
    protocol: "http",
    state: rowState.preview,
    sandbox: { id: "sandbox-story", state: rowState.sandbox },
  })) as unknown as ReadonlyArray<CodingPreviewRow>;

  const previewsView = (): StoryZeroView => {
    if (initial === "loading") return { current: [], details: UNKNOWN };
    if (initial === "failed") return { current: [], details: ERRORED };
    if (initial === "empty") return { current: [], details: COMPLETE };

    return { current: previews, details: COMPLETE };
  };

  const targetFor: Record<Scenario, string | null> = {
    loading: null,
    failed: null,
    empty: null,
    choose: null,
    live: "preview-storefront",
    history: "preview-storefront",
    waiting: "preview-storefront",
    idle: "preview-storefront",
    gone: "preview-removed",
  };

  let tab = $state<BrowserTabRow>({
    id: `tab-story-${initial}`,
    targetId: targetFor[initial],
    path: targetFor[initial] === null ? null : "/checkout?step=2",
    title: "Storefront",
  });

  if (initial === "history") {
    writePreviewHistory({
      tabId: `tab-story-${initial}`,
      history: {
        previewId: "preview-storefront",
        requested: "/checkout?step=2",
        entries: ["/checkout?step=2", "/cart", "/checkout?step=3"],
        index: 1,
      },
      savedAt: Date.now(),
    });
  }

  const page = ({ name, port }: CodingPreviewRow, path: string) =>
    `data:text/html;charset=utf-8,${encodeURIComponent(
      `<body style="margin:0;font:15px/1.5 system-ui;color:#18181b;display:grid;place-items:center;height:100vh"><main style="text-align:center"><h1 style="font-size:20px;margin:0 0 4px">${name ?? `Port ${port}`}</h1><code>${path}</code></main></body>`,
    )}`;

  setIsPhoneContext();
  setQueryClientContext(new QueryClient());
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(
    (queryName) =>
      queryName === "ai.codingPreviews" ? previewsView() : { current: undefined, details: UNKNOWN },
    ({ mutatorName, args }) => {
      if (mutatorName === "panelTab.navigate") tab = { ...tab, ...(args as BrowserTabRow) };

      return Promise.resolve();
    },
  );
</script>

<Tooltip.Provider>
  <div
    class={cn(
      "bg-background text-foreground relative border-l border-border/70",
      phone ? "h-[720px] w-[390px]" : "h-[560px] w-[520px]",
    )}
  >
    <BrowserTab
      {tab}
      panel={{ tabs: [], activate: () => undefined, conversationType: "claudeCode" }}
      conversationId={CONVERSATION_ID}
      active
      frameUrlFor={page}
    />
  </div>
</Tooltip.Provider>

<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { ContextQuoteSource } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import { m } from "@reintersect/copy/messages";
  import { setExternalReferenceAdapter } from "@reintersect/tiptap-svelte";
  import { mergeProps, setIsPhoneContext } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import ContextQuoteCard from "./ContextQuoteCard.svelte";

  type ReferenceQueryName = "calls.reference" | "posts.reference";

  interface Props {
    text: string;
    quote: string;
    href: string;
    source?: ContextQuoteSource;
    details?: ExternalReferenceDetails;
    rows?: Partial<Record<ReferenceQueryName, unknown>>;
  }

  const { text, quote, href, source, details, rows = {} }: Props = $props();

  const noop = () => undefined;

  const view = (current: () => unknown) => ({
    get current() {
      return current();
    },
    get details() {
      return { type: "complete" as const };
    },
    destroy: noop,
    updateTTL: noop,
  });

  setIsPhoneContext();
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: noop }) },
    destroyView: noop,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: unknown,
      _options: unknown,
      _args: unknown,
      queryName?: string,
    ) =>
      view(() =>
        queryName === "calls.reference" || queryName === "posts.reference"
          ? rows[queryName]
          : undefined,
      ),
  });
  setExternalReferenceAdapter({
    resolve: () =>
      details === undefined
        ? new Promise<ExternalReferenceDetails>(noop)
        : Promise.resolve(details),
    settingsHref: noop,
    accountSettingsHref: noop,
    scopeKey: () => "workspace-story",
  });
</script>

<CallStoryFrame class="min-h-[420px] p-6">
  <div class="w-[340px] max-w-full">
    <ContextQuoteCard
      {quote}
      {href}
      {source}
      label={m.calls_panel_context_echo_quote_label()}
      onopen={noop}
    >
      {#snippet trigger(triggerProps)}
        <a
          {...mergeProps(triggerProps, { onclick: (event: MouseEvent) => event.preventDefault() })}
          {href}
          class="group flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CheckCheck class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate text-[13px] leading-snug text-foreground">
            {text}
          </span>
          <ArrowUpRight
            class="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        </a>
      {/snippet}
    </ContextQuoteCard>
  </div>
</CallStoryFrame>

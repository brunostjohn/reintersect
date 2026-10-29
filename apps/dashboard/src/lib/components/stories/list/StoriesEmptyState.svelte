<script module lang="ts">
  import { m } from "@reintersect/copy/messages";

  export type StoriesEmptyKind = "empty" | "dismissed" | "noResults" | "filtered" | "error";

  interface EmptyCopy {
    readonly title: string;
    readonly body: string | null;
    readonly action: string | null;
  }

  const COPY: Record<StoriesEmptyKind, (query: string) => EmptyCopy> = {
    empty: () => ({
      title: m.stories_empty_title(),
      body: m.stories_empty_body(),
      action: null,
    }),
    dismissed: () => ({
      title: m.stories_dismissed_empty_title(),
      body: m.stories_dismissed_empty_body(),
      action: null,
    }),
    noResults: (query) => ({
      title: m.stories_no_results({ query: query.trim() }),
      body: null,
      action: m.common_actions_clear_search(),
    }),
    filtered: () => ({
      title: m.stories_phase_empty_title(),
      body: null,
      action: m.stories_phase_clear(),
    }),
    error: () => ({
      title: m.stories_load_failed(),
      body: null,
      action: m.common_actions_try_again(),
    }),
  };
</script>

<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { Match } from "effect";

  interface Props {
    kind: StoriesEmptyKind;
    query?: string;
    onaction?: () => void;
    onclearsearch?: () => void;
    onclearphase?: () => void;
  }

  const { kind, query = "", onaction, onclearsearch, onclearphase }: Props = $props();

  const copy = $derived(COPY[kind](query));
  const action = $derived(
    Match.value(kind).pipe(
      Match.when("noResults", () => onclearsearch),
      Match.when("filtered", () => onclearphase),
      Match.orElse(() => onaction),
    ),
  );
</script>

<div
  class="flex flex-col items-center gap-1 px-6 py-16 text-center"
  role={kind === "error" ? "alert" : "status"}
  data-stories-empty={kind}
>
  <p class="text-sm font-medium text-foreground">{copy.title}</p>
  {#if copy.body}
    <p class="max-w-[38ch] text-[13px] leading-5 text-balance text-muted-foreground">
      {copy.body}
    </p>
  {/if}
  {#if copy.action && action}
    <Button variant="outline" size="sm" class="mt-3 h-8 text-[13px]" onclick={action}>
      {copy.action}
    </Button>
  {/if}
</div>

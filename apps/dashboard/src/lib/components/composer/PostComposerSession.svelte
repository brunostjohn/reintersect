<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { KeyboardInset } from "@reintersect/ui";
  import type { queries as zeroQueries } from "@reintersect/zero";
  import type {
    ComposerCloseReason,
    ComposerSource,
    ResolvedComposerSource,
    SavedDraftRow,
  } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import PostComposerRuntime from "$lib/components/composer/PostComposerRuntime.svelte";
  import DraftErrorState from "$lib/components/drafts/DraftErrorState.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  interface Props {
    source: ComposerSource;
    keyboardInset: KeyboardInset;
    circles: NonNullable<QueryResultType<typeof zeroQueries.circles.myCircles>>;
    finalizeClose: (reason: ComposerCloseReason) => void;
  }

  const { source, keyboardInset, circles, finalizeClose }: Props = $props();
  const dismiss = () => finalizeClose("dismissed");

  const draftQuery = useZeroQuery(() =>
    source.type === "draft" ? queries.postDrafts.byId({ id: source.draftId }) : undefined,
  );
  let seededDraft = $state.raw<SavedDraftRow>();
  watch(
    () => draftQuery.current,
    (draft) => {
      if (seededDraft === undefined && draft) seededDraft = draft;
    },
  );

  const resolvedSource = $derived.by((): ResolvedComposerSource | undefined => {
    if (source.type === "working") return { type: "working" };
    if (seededDraft) return { type: "draft", draft: seededDraft };
  });

  let runtimeRef = $state<ReturnType<typeof PostComposerRuntime> | null>(null);

  export const handleCloseRequest = (intent: "explicit" | "passive" = "explicit") =>
    runtimeRef?.handleCloseRequest(intent) ?? true;
</script>

{#if resolvedSource}
  <PostComposerRuntime
    bind:this={runtimeRef}
    source={resolvedSource}
    {keyboardInset}
    {circles}
    {finalizeClose}
  />
{:else if draftQuery.error}
  <DraftErrorState
    message="This draft could not be loaded."
    onRetry={() => draftQuery.refetch()}
    onClose={dismiss}
  />
{:else if draftQuery.notFound}
  <div
    class="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center"
    {...testIdProps("savedDraftMissing")}
  >
    <p class="text-sm text-muted-foreground">
      This draft is no longer available. It may have been deleted or already published.
    </p>
    <Button variant="outline" onclick={dismiss}>Close</Button>
  </div>
{:else}
  <div
    class="flex min-h-40 flex-col items-center justify-center gap-3 p-6"
    {...testIdProps("savedDraftLoading")}
  >
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    <Button variant="outline" aria-label="Close composer" onclick={dismiss}>Close</Button>
  </div>
{/if}

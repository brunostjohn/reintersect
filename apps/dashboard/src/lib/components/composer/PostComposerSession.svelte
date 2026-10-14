<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries as zeroQueries } from "@reintersect/zero";
  import type {
    ComposerCloseReason,
    ComposerSource,
    ResolvedComposerSource,
    SavedDraftRow,
  } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import PostComposerRuntime from "$lib/components/composer/PostComposerRuntime.svelte";
  import DraftErrorState from "$lib/components/drafts/DraftErrorState.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  interface Props {
    source: ComposerSource;
    circles: NonNullable<QueryResultType<typeof zeroQueries.circles.myCircles>>;
    chatCircleIds: ReadonlyArray<string>;
    circlesSettled: boolean;
    finalizeClose: (reason: ComposerCloseReason) => void;
  }

  const { source, circles, chatCircleIds, circlesSettled, finalizeClose }: Props = $props();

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
    {circles}
    {chatCircleIds}
    {circlesSettled}
    {finalizeClose}
  />
{:else if draftQuery.error}
  <DraftErrorState
    message={m.composer_draft_load_failed()}
    onRetry={() => draftQuery.refetch()}
    onClose={dismiss}
  />
{:else if draftQuery.notFound}
  <div
    class="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center"
    {...testIdProps("savedDraftMissing")}
  >
    <p class="text-sm text-muted-foreground">
      {m.composer_draft_missing()}
    </p>
    <Button variant="outline" onclick={dismiss}>{m.common_actions_close()}</Button>
  </div>
{:else}
  <div
    class="flex min-h-40 flex-col items-center justify-center gap-3 p-6"
    {...testIdProps("savedDraftLoading")}
  >
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    <Button variant="outline" aria-label={m.common_a11y_close_composer()} onclick={dismiss}
      >{m.common_actions_close()}</Button
    >
  </div>
{/if}

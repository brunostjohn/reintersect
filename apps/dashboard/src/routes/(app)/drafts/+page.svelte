<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog } from "@reintersect/ui";
  import StaggeredShow from "@reintersect/ui/components/StaggeredShow";
  import { mutators, queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import DraftCard from "$lib/components/drafts/DraftCard.svelte";
  import DraftErrorState from "$lib/components/drafts/DraftErrorState.svelte";
  import DraftsEmptyState from "$lib/components/drafts/DraftsEmptyState.svelte";
  import DraftsGridSkeleton from "$lib/components/drafts/DraftsGridSkeleton.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { testIdProps } from "$lib/utils";

  const z = useZero();
  const draftsQuery = useZeroQuery(() => queries.postDrafts.mine());
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());

  useTitle((titleStore) => {
    titleStore.title = m.composer_drafts_page_title();
  });

  const drafts = $derived(draftsQuery.current ?? []);
  const circles = $derived(circlesQuery.current ?? []);

  const loading = $derived(!draftsQuery.complete && drafts.length === 0);
  const empty = $derived(draftsQuery.complete && drafts.length === 0);

  let confirming = $state<{ id: string; title: string } | null>(null);

  const handleConfirmDelete = async () => {
    const draft = confirming;
    confirming = null;
    if (!draft) return;

    const { client, server } = z.mutate(mutators.postDraft.delete({ id: draft.id }));
    const serverResult = server.catch((error) => ({ type: "error" as const, error }));
    const clientResult = await client.catch((error) => ({ type: "error" as const, error }));

    if (clientResult.type === "error") {
      void serverResult;
      toast.error(m.composer_drafts_delete_failed(), {
        description: m.common_feedback_please_try_again(),
      });
      return;
    }

    void serverResult.then((result) => {
      if (result.type === "error") {
        toast.error(m.composer_drafts_delete_failed(), {
          description: m.composer_drafts_delete_failed_restored(),
        });
      }
    });
  };

  const handleStartConversation = () => {
    composerState.openFrom({ entrypoint: "drafts_page" });
  };
</script>

<div class="mx-auto w-full max-w-[1080px] px-8 pb-20">
  <header class="mb-6 pb-[22px] pt-8">
    <h1
      class="flex items-center gap-3 text-[26px] font-semibold tracking-[-0.02em] text-foreground"
    >
      {m.common_labels_drafts()}
      {#if draftsQuery.incompleteWithData}
        <StaggeredShow delay={300}>
          <LoaderCircle
            class="size-4 shrink-0 animate-spin text-muted-foreground"
            aria-label={m.composer_drafts_loading()}
          />
        </StaggeredShow>
      {/if}
    </h1>
  </header>

  {#if draftsQuery.error}
    <DraftErrorState
      message={m.composer_drafts_load_failed()}
      onRetry={() => draftsQuery.refetch()}
    />
  {:else if loading}
    <DraftsGridSkeleton />
  {:else if empty}
    <DraftsEmptyState onStartConversation={handleStartConversation} />
  {:else}
    <div class="grid grid-cols-1 items-start gap-4 min-[900px]:grid-cols-2">
      {#each drafts as draft (draft.id)}
        <DraftCard
          {draft}
          {circles}
          onOpen={() => composerState.openSavedDraft(draft.id)}
          onDelete={(displayTitle) => (confirming = { id: draft.id, title: displayTitle })}
        />
      {/each}
    </div>
  {/if}
</div>

<AlertDialog.Root
  open={confirming !== null}
  onOpenChange={(open) => {
    if (!open) confirming = null;
  }}
>
  <AlertDialog.Content class="max-w-[420px]" {...testIdProps("deleteDraftDialog")}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.composer_drafts_delete_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.composer_drafts_delete_description({ title: confirming?.title ?? "" })}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{m.composer_drafts_delete_keep()}</AlertDialog.Cancel>
      <AlertDialog.Action
        {...testIdProps("confirmDeleteDraft")}
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        onclick={handleConfirmDelete}
      >
        {m.composer_drafts_delete_draft()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

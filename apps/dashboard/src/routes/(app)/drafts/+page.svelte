<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { AlertDialog } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import DraftCard from "$lib/components/drafts/DraftCard.svelte";
  import DraftErrorState from "$lib/components/drafts/DraftErrorState.svelte";
  import DraftsEmptyState from "$lib/components/drafts/DraftsEmptyState.svelte";
  import DraftsGridSkeleton from "$lib/components/drafts/DraftsGridSkeleton.svelte";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { testIdProps } from "$lib/utils";

  const z = useZero();
  const draftsQuery = useZeroQuery(() => queries.postDrafts.mine());
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());

  useTitle((titleStore) => {
    titleStore.title = "Drafts | Reintersect";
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
      toast.error("The draft could not be deleted.", { description: "Please try again." });
      return;
    }

    void serverResult.then((result) => {
      if (result.type === "error") {
        toast.error("The draft could not be deleted.", {
          description: "It has been restored. Please try again.",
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
      Drafts
      {#if draftsQuery.incompleteWithData}
        <StaggeredShow delay={300}>
          <LoaderCircle
            class="size-4 shrink-0 animate-spin text-muted-foreground"
            aria-label="Loading drafts"
          />
        </StaggeredShow>
      {/if}
    </h1>
  </header>

  {#if draftsQuery.error}
    <DraftErrorState message="Drafts could not be loaded." onRetry={() => draftsQuery.refetch()} />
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
      <AlertDialog.Title>Delete this draft?</AlertDialog.Title>
      <AlertDialog.Description>
        “{confirming?.title}” will be removed from the server and from every device you're signed in
        on. This can't be undone.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Keep it</AlertDialog.Cancel>
      <AlertDialog.Action
        {...testIdProps("confirmDeleteDraft")}
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        onclick={handleConfirmDelete}
      >
        Delete draft
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

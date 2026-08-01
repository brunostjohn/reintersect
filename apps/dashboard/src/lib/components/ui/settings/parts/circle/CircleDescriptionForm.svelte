<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Label, Textarea, useActionFeedback } from "@reintersect/ui";
  import { mutators, TEAM_DESCRIPTION_MAX_LENGTH } from "@reintersect/zero";
  import { useDebounce } from "runed";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    circleId: string;
    description: string | null;
  }

  const { circleId, description }: Props = $props();
  const z = useZero();
  const reportError = standardErrorHandlerFactory("Failed to update circle description");

  // svelte-ignore state_referenced_locally
  let draft = $state(description ?? "");
  // svelte-ignore state_referenced_locally
  let savedDescription = $state(description);
  let editRevision = $state(0);
  let completedRevision = $state(-1);
  let saveQueued = $state(false);

  const normalizedDescription = $derived(draft.trim() || null);

  const saveFeedback = useActionFeedback(() => ({
    tooltips: {
      idle: "Description changes save automatically",
      running: "Saving description",
      completed: "Description saved",
    },
  }));
  const showSaved = $derived(
    saveFeedback.completed && completedRevision === editRevision && !saveQueued,
  );

  const saveDescription = async (nextDescription: string | null, revision: number) => {
    const { client, server } = z.mutate(
      mutators.team.updateDescription({
        id: circleId,
        description: nextDescription,
      }),
    );

    const optimistic = await client.catch((error) => ({ type: "error" as const, error }));

    if (optimistic.type === "error") throw optimistic.error;

    const authoritative = await server.catch((error) => ({ type: "error" as const, error }));

    if (authoritative.type === "error") throw authoritative.error;

    savedDescription = nextDescription;
    completedRevision = revision;
  };

  const flushQueuedSave = async () => {
    if (!saveQueued || saveFeedback.running) return;

    saveQueued = false;
    const nextDescription = normalizedDescription;
    const revision = editRevision;

    if (nextDescription !== savedDescription) {
      await saveFeedback.run(() => saveDescription(nextDescription, revision)).catch(reportError);
    }

    if (saveQueued) void flushQueuedSave();
  };

  const requestSave = () => {
    saveQueued = true;
    void flushQueuedSave();
  };

  const debouncedSave = useDebounce(requestSave, 500);

  const handleInput = () => {
    editRevision += 1;
    saveQueued = false;
    debouncedSave();
  };
</script>

<div class="space-y-3 px-4 pb-4 sm:px-5">
  <div>
    <Label for="circle-description">Description</Label>
    <p id="circle-description-help" class="mt-px text-[13px] text-muted-foreground">
      Give people and AI tools context about what belongs in this circle.
    </p>
  </div>

  <Textarea
    id="circle-description"
    aria-describedby="circle-description-help circle-description-count"
    bind:value={draft}
    maxlength={TEAM_DESCRIPTION_MAX_LENGTH}
    rows={4}
    placeholder="What is this circle for?"
    oninput={handleInput}
  />

  <div class="flex min-h-5 items-center justify-between gap-3">
    <p id="circle-description-count" class="text-xs text-muted-foreground/70">
      {draft.length}/{TEAM_DESCRIPTION_MAX_LENGTH}
    </p>
    <div
      role="status"
      aria-live="polite"
      class="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
    >
      {#if saveFeedback.running}
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
        <span>Saving…</span>
      {:else if showSaved}
        <Check class="size-3.5 text-green-600 dark:text-green-500" aria-hidden="true" />
        <span>Saved</span>
      {/if}
    </div>
  </div>
</div>

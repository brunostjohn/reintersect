<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import type { StoryGuidanceDraft, StoryGuidanceNewLine } from "./types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { STORY_UNGATED_KEY } from "@reintersect/effect/schema";
  import { useStoryEditorAdapter } from "@reintersect/tiptap-svelte";
  import { ResponsiveDialog } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import StoryGuidanceGroup from "./StoryGuidanceGroup.svelte";
  import {
    isStoryGuidanceFull,
    storyGuidanceGroups,
    storyGuidanceMemberIds,
    storyGuidanceStatus,
  } from "./storyGuidance";

  interface Props {
    open: boolean;
    storyId: string;
  }

  let { open = $bindable(), storyId }: Props = $props();

  const auth = useAuthContext();
  const adapter = useStoryEditorAdapter();
  const agentNoun = useAgentNoun();

  let editingId = $state<string | null>(null);
  let addingKey = $state<string | null>(null);
  let draft = $state.raw<StoryGuidanceDraft | null>(null);

  const guidance = useZeroQuery(() => queries.stories.guidance({ storyId }));
  const lines = $derived(guidance.current ?? []);
  const groups = $derived(storyGuidanceGroups(lines));
  const memberIds = $derived(storyGuidanceMemberIds(lines));
  const members = useZeroQuery(() =>
    memberIds.length === 0 ? undefined : queries.people.typersMembers({ typers: memberIds }),
  );
  const people = $derived(
    new Map(Array.map(members.current ?? [], (member) => [member.id, member] as const)),
  );
  const status = $derived(
    storyGuidanceStatus({
      failed: guidance.error !== undefined,
      linesKnown: guidance.complete || guidance.incompleteWithData,
      namesKnown:
        memberIds.length === 0 ||
        members.complete ||
        members.incompleteWithData ||
        members.error !== undefined,
      lineCount: lines.length,
    }),
  );
  const noun = $derived(adapter?.agentNoun ?? agentNoun);

  const edit = useZeroMutation(() => ({
    mutator: mutators.stories.editGuidance,
    errorMessage: m.stories_page_guidance_edit_failed(),
  }));
  const remove = useZeroMutation(() => ({
    mutator: mutators.stories.editGuidance,
    errorMessage: m.stories_page_guidance_remove_failed(),
  }));
  const add = useZeroMutation(() => ({
    mutator: mutators.stories.addGuidance,
    onError: ({ error }, { gate, kind, text }) => {
      const refused = isStoryGuidanceFull(error);
      const key = gate ?? STORY_UNGATED_KEY;

      if (!refused) toast.error(m.stories_page_guidance_add_failed());
      draft = { key, kind, text, refused };
      addingKey = key;
    },
  }));

  const save = (guidanceId: string, text: string) => {
    editingId = null;
    void edit.mutate({ guidanceId, change: { _tag: "edit", text } });
  };

  const retire = (guidanceId: string) => {
    if (editingId === guidanceId) editingId = null;
    void remove.mutate({ guidanceId, change: { _tag: "retire" } });
  };

  const startEditing = (guidanceId: string | null) => {
    editingId = guidanceId;
    if (guidanceId !== null) addingKey = null;
  };

  const toggleAdding = (key: string, adding: boolean) => {
    draft = null;
    addingKey = adding ? key : null;
    if (adding) editingId = null;
  };

  const addLine = (gate: StoryGate | null, line: StoryGuidanceNewLine) => {
    draft = null;
    addingKey = null;
    void add.mutate({
      id: createId(),
      storyId,
      gate,
      kind: line.kind,
      text: line.text,
      createdAt: Date.now(),
    });
  };

  const holdWhileWriting = (event: KeyboardEvent) => {
    if (editingId !== null || addingKey !== null) event.preventDefault();
  };

  const resetOnClose = (next: boolean) => {
    if (next) return;

    editingId = null;
    addingKey = null;
    draft = null;
  };
</script>

<ResponsiveDialog.Root bind:open onOpenChange={resetOnClose}>
  <ResponsiveDialog.Content
    class="flex max-h-[min(40rem,85dvh)] flex-col gap-0 p-0 sm:max-w-lg sm:rounded-xl"
    dialogOnEscapeKeydown={holdWhileWriting}
  >
    <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-3 text-left" dialogClass="pr-12">
      <ResponsiveDialog.Title class="text-base">{m.stories_page_guidance()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-[13px] leading-5">
        {m.stories_page_guidance_description({ agent: noun.title })}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>

    <div
      class="min-h-24 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      aria-busy={status === "loading"}
      data-story-guidance={status}
    >
      {#if status === "error"}
        <p class="m-0 flex items-center gap-2 text-[13px] text-muted-foreground" role="alert">
          {m.stories_page_guidance_failed()}
          <button
            type="button"
            class="rounded-md px-1.5 font-medium text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onclick={() => guidance.refetch()}
          >
            {m.common_actions_try_again()}
          </button>
        </p>
      {:else if status !== "loading"}
        {#each groups as group, index (group.key)}
          <StoryGuidanceGroup
            {group}
            labelled={groups.length > 1}
            divided={index > 0}
            empty={status === "empty" && group.key === STORY_UNGATED_KEY}
            viewerId={auth.memberId}
            agent={noun.title}
            {people}
            {editingId}
            adding={addingKey === group.key}
            draft={draft?.key === group.key ? draft : null}
            onedit={startEditing}
            onsave={save}
            onremove={retire}
            onadding={(adding) => toggleAdding(group.key, adding)}
            onadd={(line) => addLine(group.gate, line)}
          />
        {/each}
      {/if}
    </div>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>

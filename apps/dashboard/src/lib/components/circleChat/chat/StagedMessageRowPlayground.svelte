<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StagedRowScenario } from "./stagedRowStoryFixtures";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import CircleChatEntry from "./CircleChatEntry.svelte";
  import StagedMessageRow from "./StagedMessageRow.svelte";
  import { heldAttachment, STAGED_ROW_STORIES } from "./stagedRowStoryFixtures";

  interface Props {
    scenario?: StagedRowScenario;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { scenario = "uploading", theme, width = "main" }: Props = $props();

  const story = $derived(STAGED_ROW_STORIES[scenario]);

  let deleted = $state(false);
  let retried = $state(false);

  const uploadOf = (localId: string) => {
    const upload = [...(story.headUploads ?? []), ...story.uploads].find(
      (candidate) => candidate.localId === localId,
    );
    const held = story.held.get(localId);

    return upload === undefined || held === undefined ? undefined : heldAttachment(upload, held);
  };
</script>

<ChatStoryProvider {theme} {width}>
  <div
    class="mx-auto flex w-full max-w-3xl flex-col pb-6"
    data-chat-story-rows=""
    data-story-retried={retried ? "" : undefined}
  >
    <CircleChatEntry row={story.before} previous={undefined} mark="none" />
    {#if story.head}
      <StagedMessageRow
        row={story.head}
        uploads={story.headUploads ?? []}
        grouped={false}
        day={false}
        {uploadOf}
        ondelete={() => undefined}
        onretry={() => undefined}
      />
    {/if}
    {#if !deleted}
      <StagedMessageRow
        row={story.row}
        uploads={story.uploads}
        grouped={story.grouped}
        day={false}
        status={story.status}
        {uploadOf}
        ondelete={() => (deleted = true)}
        onretry={() => (retried = true)}
      />
    {/if}
  </div>
</ChatStoryProvider>

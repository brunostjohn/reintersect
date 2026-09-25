<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReplyActions from "./ReplyActions.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply row actions",
    component: ReplyActions,
    parameters: { layout: "centered" },
  });
</script>

<script lang="ts">
  import { DropdownContextMenu, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  setIsPhoneContext();

  const REPLY = { id: "reply-story", postId: "post-story", repliesToId: null };
  let editor = $state<HTMLTextAreaElement>();
  let blurCount = $state(0);
  const focusEditor = () => editor?.focus({ preventScroll: true });
</script>

{#snippet row(reply: typeof REPLY | null, live = true)}
  <Tooltip.Provider>
    <DropdownContextMenu.Root>
      <DropdownContextMenu.Area class="relative flex min-h-16 w-80 items-center px-5">
        {#if reply}
          <span class="text-sm">Alex Morgan</span>
          <ReplyActions
            {reply}
            {live}
            teamId="team-story-design"
            hovering
            dropdownOpen={false}
            onReplyClick={focusEditor}
            onEmojiPickerOpenChange={() => {}}
          />
        {/if}
      </DropdownContextMenu.Area>
      {#if reply && live}
        <DropdownContextMenu.Content>
          <DropdownContextMenu.Item onSelect={focusEditor}>Reply</DropdownContextMenu.Item>
        </DropdownContextMenu.Content>
      {/if}
    </DropdownContextMenu.Root>
  </Tooltip.Provider>
{/snippet}

<Story name="Focused draft">
  <WorkspaceEmojiPickerPlayground>
    <div class="flex w-80 flex-col gap-4">
      {@render row(REPLY)}
      <label class="flex flex-col gap-2 text-sm">
        Draft
        <textarea
          bind:this={editor}
          class="min-h-24 rounded-lg border bg-background p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onblur={() => (blurCount += 1)}
          {@attach (element) => element.focus()}
        >Keep this draft while changing targets</textarea>
      </label>
      <p class="text-sm text-muted-foreground">Draft blur events: {blurCount}</p>
    </div>
  </WorkspaceEmojiPickerPlayground>
</Story>

<Story name="Loading row">
  <WorkspaceEmojiPickerPlayground> {@render row(REPLY, false)} </WorkspaceEmojiPickerPlayground>
</Story>

<Story
  name="Unavailable reply"
  parameters={{ docs: { description: { story: "A missing reply renders no row actions." } } }}
>
  <WorkspaceEmojiPickerPlayground> {@render row(null)} </WorkspaceEmojiPickerPlayground>
</Story>

<Story
  name="No replies"
  parameters={{ docs: { description: { story: "An empty reply list renders no row actions." } } }}
>
  <WorkspaceEmojiPickerPlayground> {@render row(null)} </WorkspaceEmojiPickerPlayground>
</Story>

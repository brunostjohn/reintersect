<script lang="ts">
  import type { StoryGuidanceLine, StoryGuidancePerson } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, ReintersectMarkAvatar } from "@reintersect/ui";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import { storyFirstName } from "$lib/components/stories/document/storyGateLabels.svelte";
  import { STORY_MENU_TRIGGER_CLASS } from "$lib/components/stories/storyMenuTrigger";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import StoryGuidanceEditor from "./StoryGuidanceEditor.svelte";
  import { storyGuidanceCredit } from "./storyGuidance";

  interface Props {
    line: StoryGuidanceLine;
    limit: number;
    viewerId: string;
    people: ReadonlyMap<string, StoryGuidancePerson>;
    editing: boolean;
    onedit: () => void;
    oncancel: () => void;
    onsave: (text: string) => void;
    onremove: () => void;
  }

  const { line, limit, viewerId, people, editing, onedit, oncancel, onsave, onremove }: Props =
    $props();

  const credit = $derived(storyGuidanceCredit(line));

  const nameOf = (memberId: string) =>
    memberId === viewerId
      ? m.stories_page_guidance_you()
      : storyFirstName(people.get(memberId)?.user);

  const editedLabel = (memberId: string) => {
    if (memberId === viewerId) return m.stories_page_guidance_edited_by_you();

    return m.stories_page_guidance_edited_by({ name: storyFirstName(people.get(memberId)?.user) });
  };
</script>

<li class="flex min-w-0 items-center gap-2 py-1.5" data-story-guidance-line={line.id}>
  <div class="flex min-w-0 flex-1 flex-col gap-1">
    {#if editing}
      <StoryGuidanceEditor text={line.text} {limit} {onsave} {oncancel} />
    {:else}
      <button
        type="button"
        class="-mx-1.5 -my-0.5 block w-[calc(100%+0.75rem)] min-w-0 cursor-text rounded-md px-1.5 py-0.5 text-start text-sm leading-5 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        title={m.common_actions_edit()}
        onclick={onedit}
        data-story-guidance-text=""
      >
        {#if credit.authorId === null}
          <MachineText wrap>{line.text}</MachineText>
        {:else}
          <span class="block text-pretty text-foreground">{line.text}</span>
        {/if}
      </button>
    {/if}

    <p class="m-0 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
      {#if credit.authorId === null}
        <ReintersectMarkAvatar class="size-4 shrink-0" />
        <span class="shrink-0">{m.common_labels_reintersect()}</span>
      {:else}
        <AvatarWrapper
          memberId={credit.authorId}
          user={people.get(credit.authorId)?.user}
          sizes="16px"
          class="size-4 shrink-0"
        />
        <span class="min-w-0 truncate">{nameOf(credit.authorId)}</span>
      {/if}
      <span aria-hidden="true">·</span>
      <span class="shrink-0">{m.stories_page_guidance_kind({ kind: line.kind })}</span>
      {#if credit.editorId !== null}
        <span aria-hidden="true">·</span>
        <span class="min-w-0 truncate">{editedLabel(credit.editorId)}</span>
      {/if}
    </p>
  </div>

  <DropdownContextMenu.Root>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class={STORY_MENU_TRIGGER_CLASS}
          aria-label={m.stories_page_guidance_line_actions()}
          data-story-guidance-menu=""
        >
          <Ellipsis class="size-4" />
        </button>
      {/snippet}
    </DropdownContextMenu.Button>
    <DropdownContextMenu.Content
      dropdownAlign="end"
      mobileAccessibleLabel={m.stories_page_guidance_line_actions()}
    >
      <DropdownContextMenu.Item deferSelectUntilClosed onSelect={onedit}>
        <Pencil class="mr-2 size-4" />
        <span>{m.common_actions_edit()}</span>
      </DropdownContextMenu.Item>
      <DropdownContextMenu.Item destructive onSelect={onremove}>
        <Trash2 class="mr-2 size-4" />
        <span>{m.common_actions_remove()}</span>
      </DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</li>

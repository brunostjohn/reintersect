<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CircleMinus from "@lucide/svelte/icons/circle-minus";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { STORY_MENU_TRIGGER_CLASS } from "$lib/components/stories/storyMenuTrigger";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    sourceId: string;
    onopen: () => void;
  }

  const { sourceId, onopen }: Props = $props();

  const remove = useZeroMutation(() => ({
    mutator: mutators.stories.removeSource,
    errorMessage: m.stories_pane_remove_failed(),
  }));
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Button>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class={STORY_MENU_TRIGGER_CLASS}
        aria-label={m.stories_row_actions()}
        data-pane-story-menu=""
      >
        <Ellipsis class="size-4" />
      </button>
    {/snippet}
  </DropdownContextMenu.Button>
  <DropdownContextMenu.Content dropdownAlign="end" mobileAccessibleLabel={m.stories_row_actions()}>
    <DropdownContextMenu.Item onSelect={onopen}>
      <ArrowUpRight class="mr-2 size-4" />
      <span>{m.common_actions_open()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item onSelect={() => void remove.mutate({ sourceId })}>
      <CircleMinus class="mr-2 size-4" />
      <span>{m.stories_pane_remove()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

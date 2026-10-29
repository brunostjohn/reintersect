<script lang="ts">
  import type { StoryThreadRefusal } from "./types";
  import FilePlus from "@lucide/svelte/icons/file-plus";
  import Plus from "@lucide/svelte/icons/plus";
  import TextSearch from "@lucide/svelte/icons/text-search";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";
  import FindThreadPopover from "./FindThreadPopover.svelte";
  import { storyThreadRefusal } from "./storyCompose";

  interface Props {
    creating: boolean;
    oncreate: () => void;
  }

  const { creating, oncreate }: Props = $props();

  const phone = useIsPhone();

  const handoff = { pending: false };

  let trigger = $state<HTMLElement | null>(null);
  let findOpen = $state(false);
  let prompt = $state("");
  let refusal = $state<StoryThreadRefusal | null>(null);

  const find = useZeroMutation(() => ({
    mutator: mutators.stories.findThread,
    notifyError: false,
    onSuccess: () => {
      findOpen = false;
      prompt = "";
    },
    onError: ({ error }, { prompt: refused }) => {
      prompt = refused;
      refusal = storyThreadRefusal(error);
      findOpen = true;
    },
  }));

  const chooseFind = () => {
    handoff.pending = !phone.current;
    refusal = null;
    findOpen = true;
  };

  const keepFocusForFind = (event: Event) => {
    if (handoff.pending) event.preventDefault();

    handoff.pending = false;
  };

  const submit = (text: string) => {
    refusal = null;
    void find.mutate({ storyId: createId(), prompt: text });
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Button>
    {#snippet child({ props })}
      <Button
        {...props}
        bind:ref={trigger}
        variant="outline"
        size="sm"
        class="h-8 w-8 shrink-0 gap-1.5 px-0 text-[13px] @[40rem]/stories-head:w-auto @[40rem]/stories-head:px-3 [@media(pointer:coarse)]:h-9 [@media(pointer:coarse)]:min-w-9"
        disabled={creating}
        data-stories-new=""
      >
        <Plus class="size-4" aria-hidden="true" />
        <span class="sr-only @[40rem]/stories-head:not-sr-only">{m.stories_new()}</span>
      </Button>
    {/snippet}
  </DropdownContextMenu.Button>
  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.stories_new()}
    dropdownAlign="end"
    dropdownSideOffset={6}
    onCloseAutoFocus={keepFocusForFind}
  >
    <DropdownContextMenu.Item onSelect={oncreate} data-stories-new-blank="">
      <FilePlus class="mr-2 size-4" />
      <span>{m.stories_new()}</span>
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item
      deferSelectUntilClosed
      onSelect={chooseFind}
      data-stories-find-thread=""
    >
      <TextSearch class="mr-2 size-4" />
      <span>{m.stories_thread_find()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<FindThreadPopover
  bind:open={findOpen}
  bind:prompt
  anchor={trigger}
  {refusal}
  pending={find.isPending}
  onsubmit={submit}
/>

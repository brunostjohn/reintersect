<script lang="ts">
  import { Button, Dialog } from "@reintersect/ui";
  import { onMount } from "svelte";
  import type { JSONContent } from "@tiptap/core";
  import { composerState } from "./composerState.svelte";
  import { Tiptap } from "../ui";

  let open = $state(false);

  const handleInitTasks = () => {};
  const handleExitTasks = () => {};

  const handleOpenChange = (open: boolean) => {
    if (open) handleInitTasks();
    else handleExitTasks();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.altKey && e.key === "N") {
      e.preventDefault();
      open = !open;
    }
  };

  const handleComposerStateChange = (newOpen: boolean) => {
    open = newOpen;
  };

  onMount(() => {
    composerState.subscribe(handleComposerStateChange);

    return () => composerState.unsubscribe(handleComposerStateChange);
  });

  let editorRef: Tiptap | null = $state(null);

  let title = $state("");
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  let titleFocused = $state(false);
  let titleRef: HTMLTextAreaElement | null = $state(null);
  let content = $state<JSONContent | null>(null);

  const handleFocusChange = (focus: boolean) => {
    console.log("focus", focus);
  };

  const handleTitleInput = () => {
    titleRef!.style.height = "auto";
    titleRef!.style.height = `${titleRef!.scrollHeight}px`;
    title = title.replace(/\n/g, "");
  };

  const handleTitleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      titleRef!.blur();
      editorRef?.focusEditor();
    }
  };

  const handleSubmitKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey && e.key === "Enter") {
      e.preventDefault();
      console.log("submit here");
    }
  };
</script>

<svelte:window onkeydown={handleKeyDown} />

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content class="top-[50%] w-[70%] max-w-screen-xl sm:rounded-xl lg:w-[64rem]">
    <input
      type="text"
      class="mx-4 mb-2 mt-4 bg-transparent !outline-none"
      placeholder="Which Circle do you want to start a conversation in?"
    />
    <textarea
      class="mr-6N mx-4 mb-2 resize-none break-words bg-transparent text-3xl font-bold !outline-none !ring-0 placeholder:text-3xl placeholder:font-bold"
      placeholder="What is this post about?"
      bind:value={title}
      rows={1}
      onfocus={() => (titleFocused = true)}
      onblur={() => (titleFocused = false)}
      oninput={handleTitleInput}
      wrap="soft"
      bind:this={titleRef}
      onkeydown={handleTitleKeyDown}
    ></textarea>
    <!-- eslint-disable-next-line svelte/valid-compile, svelte/valid-compile -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="mb-4 mr-4 flex gap-2" onkeydown={handleSubmitKeyDown}>
      <Tiptap
        bind:json={content}
        onFocusChange={handleFocusChange}
        bind:this={editorRef}
        ignoreCmdEnter
      />
    </div>
    <div class="flex justify-end">
      <Button>
        Post <span class="text-xs text-muted-foreground">⌘+Enter</span>
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>

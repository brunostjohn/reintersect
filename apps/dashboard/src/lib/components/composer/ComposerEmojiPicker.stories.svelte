<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ComposerEmojiPicker from "./ComposerEmojiPicker.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Composer/Emoji picker",
    component: ComposerEmojiPicker,
    parameters: { layout: "centered" },
  });
</script>

<script lang="ts">
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { setIsPhoneContext } from "@reintersect/ui";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  setIsPhoneContext();
  const noop = () => {};
</script>

{#snippet picker(options: { state: "loading" | "error" | "empty" | "populated"; open?: boolean })}
  <WorkspaceEmojiPickerPlayground state={options.state}>
    <ComposerEmojiPicker teamId="team-story-design" open={options.open ?? false} onPick={noop}>
      {#snippet trigger(props)}
        <button
          type="button"
          {...props}
          class="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={m.common_actions_insert_emoji()}
        >
          <SmilePlus class="size-4" />
        </button>
      {/snippet}
    </ComposerEmojiPicker>
  </WorkspaceEmojiPickerPlayground>
{/snippet}

<Story name="Closed"> {@render picker({ state: "populated" })} </Story>

<Story name="Populated"> {@render picker({ state: "populated", open: true })} </Story>

<Story name="Empty"> {@render picker({ state: "empty", open: true })} </Story>

<Story name="Loading"> {@render picker({ state: "loading", open: true })} </Story>

<Story name="Error"> {@render picker({ state: "error", open: true })} </Story>

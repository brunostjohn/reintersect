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
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  setIsPhoneContext();
  const noop = () => {};
  const client = new QueryClient();
</script>

{#snippet picker(options: { state: "loading" | "error" | "empty" | "populated"; open?: boolean })}
  <QueryClientProvider {client}>
    <Tooltip.Provider>
      <WorkspaceEmojiPickerPlayground state={options.state}>
        <ComposerEmojiPicker
          teamId="team-story-design"
          open={options.open ?? false}
          onPick={noop}
          onPickGif={() => true}
        >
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
    </Tooltip.Provider>
  </QueryClientProvider>
{/snippet}

<Story asChild name="Closed"> {@render picker({ state: "populated" })} </Story>

<Story asChild name="Populated"> {@render picker({ state: "populated", open: true })} </Story>

<Story asChild name="Empty"> {@render picker({ state: "empty", open: true })} </Story>

<Story asChild name="Loading"> {@render picker({ state: "loading", open: true })} </Story>

<Story asChild name="Error"> {@render picker({ state: "error", open: true })} </Story>

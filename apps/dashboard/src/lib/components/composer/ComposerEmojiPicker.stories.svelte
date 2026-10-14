<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ComposerEmojiPicker from "./ComposerEmojiPicker.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Composer/Emoji picker",
    component: ComposerEmojiPicker,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const opensWithoutKeyboard = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: m.common_actions_insert_emoji() }),
    );
    const drawer = await within(document.body).findByRole("dialog", {
      name: m.common_actions_insert_emoji(),
    });
    const search = within(drawer).getByPlaceholderText(m.ui_emoji_picker_search_placeholder());

    await waitFor(() => expect(drawer).toHaveFocus());
    await expect(search).not.toHaveFocus();
    await expect(within(drawer).queryByRole("tablist")).toBeNull();
  };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  interface PickerOptions {
    state: "loading" | "error" | "empty" | "populated";
    open?: boolean;
    gifs?: boolean;
    theme?: StoryTheme;
  }

  const noop = () => {};
  const client = new QueryClient();
</script>

{#snippet picker({ state, open = false, gifs = true, theme }: PickerOptions)}
  <QueryClientProvider {client}>
    <PrimitiveStoryFrame {theme}>
      <WorkspaceEmojiPickerPlayground {state}>
        <ComposerEmojiPicker
          teamId="team-story-design"
          {open}
          onPick={noop}
          onPickGif={gifs ? () => true : undefined}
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
    </PrimitiveStoryFrame>
  </QueryClientProvider>
{/snippet}

<Story asChild name="Closed"> {@render picker({ state: "populated" })} </Story>

<Story asChild name="Populated"> {@render picker({ state: "populated", open: true })} </Story>

<Story asChild name="Empty"> {@render picker({ state: "empty", open: true })} </Story>

<Story asChild name="Loading"> {@render picker({ state: "loading", open: true })} </Story>

<Story asChild name="Error"> {@render picker({ state: "error", open: true })} </Story>

<Story asChild name="Emoji only, dark">
  {@render picker({ state: "populated", open: true, gifs: false, theme: "dark" })}
</Story>

<Story asChild name="Emoji only, light">
  {@render picker({ state: "populated", open: true, gifs: false, theme: "light" })}
</Story>

<Story asChild name="Emoji only, phone" globals={PHONE} play={opensWithoutKeyboard}>
  {@render picker({ state: "populated", gifs: false, theme: "dark" })}
</Story>

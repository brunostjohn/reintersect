<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ComposerMediaPicker from "./ComposerMediaPicker.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Composer/Media picker",
    component: ComposerMediaPicker,
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  interface PickerOptions {
    state?: "populated" | "loading" | "empty" | "error";
    gifs?: boolean;
    theme?: StoryTheme;
    fullWidth?: boolean;
  }

  const client = new QueryClient();
</script>

{#snippet picker({ state = "populated", gifs = true, theme, fullWidth = false }: PickerOptions)}
  <QueryClientProvider {client}>
    <PrimitiveStoryFrame {theme}>
      <WorkspaceEmojiPickerPlayground {state}>
        <div class={fullWidth ? "w-full border-y" : "w-fit rounded-md border"}>
          <ComposerMediaPicker
            {fullWidth}
            onPick={() => {}}
            onPickGif={gifs ? () => false : undefined}
          />
        </div>
      </WorkspaceEmojiPickerPlayground>
    </PrimitiveStoryFrame>
  </QueryClientProvider>
{/snippet}

<Story asChild name="Populated">{@render picker({})}</Story>
<Story asChild name="Loading">{@render picker({ state: "loading" })}</Story>
<Story asChild name="Empty">{@render picker({ state: "empty" })}</Story>
<Story asChild name="Error">{@render picker({ state: "error" })}</Story>

<Story asChild name="Emoji and GIFs, light">{@render picker({ theme: "light" })}</Story>
<Story asChild name="Emoji and GIFs, phone" globals={PHONE}>
  {@render picker({ theme: "dark", fullWidth: true })}
</Story>

<Story asChild name="Emoji only, dark">{@render picker({ gifs: false, theme: "dark" })}</Story>
<Story asChild name="Emoji only, light">{@render picker({ gifs: false, theme: "light" })}</Story>
<Story asChild name="Emoji only, phone" globals={PHONE}>
  {@render picker({ gifs: false, theme: "dark", fullWidth: true })}
</Story>
<Story asChild name="Emoji only, loading">
  {@render picker({ gifs: false, state: "loading" })}
</Story>
<Story asChild name="Emoji only, empty">{@render picker({ gifs: false, state: "empty" })}</Story>
<Story asChild name="Emoji only, error">{@render picker({ gifs: false, state: "error" })}</Story>

<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CallEmojiPicker from "./CallEmojiPicker.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call emoji picker",
    component: CallEmojiPicker,
    parameters: { layout: "centered" },
  });
</script>

<script lang="ts">
  import type { CustomEmojiPickSurface } from "@reintersect/tiptap-svelte";
  import type { CallViewerKind } from "$lib/components/calls/types";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import { setIsPhoneContext } from "@reintersect/ui";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

  interface PickerOptions {
    viewer: CallViewerKind;
    surface?: CustomEmojiPickSurface;
    open?: boolean;
  }

  setIsPhoneContext();
  const noop = () => {};
</script>

{#snippet picker({ viewer, surface = "reaction", open = false }: PickerOptions)}
  <CallStoryFrame class="p-4">
    <CallEmojiPicker {viewer} {surface} teamId="team-story-design" {open} onPick={noop}>
      {#snippet trigger(props)}
        <button
          type="button"
          {...props}
          class="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={surface === "reaction"
            ? m.common_actions_add_reaction()
            : m.common_actions_insert_emoji()}
        >
          <SmilePlus class="size-4" />
        </button>
      {/snippet}
    </CallEmojiPicker>
  </CallStoryFrame>
{/snippet}

{#snippet member(state: "loading" | "error" | "empty" | "populated", options: PickerOptions)}
  <WorkspaceEmojiPickerPlayground {state}>
    {@render picker(options)}
  </WorkspaceEmojiPickerPlayground>
{/snippet}

<Story asChild name="Closed">{@render member("populated", { viewer: "member" })}</Story>

<Story asChild name="Member reaction">
  {@render member("populated", { viewer: "member", open: true })}
</Story>

<Story asChild name="Member composer">
  {@render member("populated", { viewer: "member", surface: "composer", open: true })}
</Story>

<Story asChild name="Member loading">
  {@render member("loading", { viewer: "member", open: true })}
</Story>

<Story asChild name="Member without custom emoji">
  {@render member("empty", { viewer: "member", open: true })}
</Story>

<Story asChild name="Member error"
  >{@render member("error", { viewer: "member", open: true })}</Story
>

<Story asChild name="Member on a phone" globals={PHONE}>
  {@render member("populated", { viewer: "member", open: true })}
</Story>

<Story asChild name="Guest">{@render picker({ viewer: "guest", open: true })}</Story>

<Story asChild name="Guest composer">
  {@render picker({ viewer: "guest", surface: "composer", open: true })}
</Story>

<Story asChild name="Guest on a phone" globals={PHONE}>
  {@render picker({ viewer: "guest", open: true })}
</Story>

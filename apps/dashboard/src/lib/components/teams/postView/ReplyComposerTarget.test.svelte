<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { createTiptap, setMentionAdapter, Tiptap } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";
  import { provideReplyComposerTarget } from "./replyComposerTarget.svelte";

  interface Props {
    registered?: boolean;
  }

  const { registered = true }: Props = $props();

  setIsPhoneContext();
  setMentionAdapter({ search: () => Promise.resolve([]), imageResolver: () => undefined });
  provideStoryZero(() => ({ current: undefined, details: STORY_COMPLETE }));

  const target = provideReplyComposerTarget();
  const tiptap = createTiptap({ type: "comments", allowUploads: false });

  let attached = $state(true);

  const registerComposer: Attachment<HTMLElement> = (element) =>
    target.register({ controller: tiptap, element });

  export const composerTarget = () => target;
  export const replyContent = () => tiptap.getJSON();
  export const appendText = (text: string) => {
    tiptap.editor.commands.insertContent(text);
  };
  export const selectText = (position: number | { from: number; to: number }) =>
    tiptap.editor.commands.setTextSelection(position);
  export const cursorPosition = () => tiptap.editor.state.selection.from;
  export const unregister = () => {
    attached = false;
  };
</script>

<Tooltip.Provider>
  <div {@attach registered && attached ? registerComposer : undefined}>
    <Tiptap controller={tiptap} />
  </div>
</Tooltip.Provider>

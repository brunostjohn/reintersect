<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { createTiptap, Tiptap } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { provideReplyComposerTarget } from "./replyComposerTarget.svelte";

  interface Props {
    registered?: boolean;
  }

  const { registered = true }: Props = $props();

  setIsPhoneContext();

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
  export const unregister = () => {
    attached = false;
  };
</script>

<Tooltip.Provider>
  <div {@attach registered && attached ? registerComposer : undefined}>
    <Tiptap controller={tiptap} />
  </div>
</Tooltip.Provider>

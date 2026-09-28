<script lang="ts">
  import { createTiptap, getDocStatus } from "@reintersect/tiptap-svelte";
  import { Tooltip } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { setSendKeyPreferencesContext } from "$lib/preferences";
  import MessageComposerView from "./MessageComposerView.svelte";

  interface Props {
    state?: "empty" | "populated" | "long" | "loading" | "error" | "typing";
  }

  const { state = "empty" }: Props = $props();

  setSendKeyPreferencesContext("dm-composer-story");
  setStoryZero(() => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };
    if (state === "typing")
      return {
        current: [{ id: "member-story", user: { firstName: "Alex", lastName: "Morgan" } }],
        details: COMPLETE,
      };

    return { current: [], details: COMPLETE };
  });

  const tiptap = createTiptap({
    type: "messages",
    placeholder: "Type a message",
    editorClass: "p-3",
    disableDefaultExtensions: true,
    allowUploads: false,
    onSend: () => tiptap.clear(),
  });
  const readyToSend = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  onMount(() => {
    if (state === "long") {
      tiptap.editor.commands.setContent(
        Array.from(
          { length: 12 },
          () => "A longer draft with a scrollbar that stays visible.",
        ).join("<br>"),
      );
      return;
    }
    if (state !== "empty")
      tiptap.editor.commands.setContent(
        "A draft that wraps onto another line while keeping the send button in view.",
      );
  });
</script>

<Tooltip.Provider>
  <div class="flex min-h-80 w-full flex-col justify-end bg-background text-foreground">
    <MessageComposerView
      {tiptap}
      typers={state === "loading" || state === "error" || state === "typing"
        ? ["member-story"]
        : []}
      readyToSend={readyToSend.current}
      onSendMessage={() => tiptap.clear()}
    />
  </div>
</Tooltip.Provider>

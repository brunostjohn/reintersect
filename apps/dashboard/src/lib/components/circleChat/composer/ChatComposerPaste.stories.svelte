<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import { STORY_REFERENCED_ISSUE } from "$lib/components/circleChat/chat/chatReferenceStoryFixtures";
  import ChatComposerPasteStoryHost from "./ChatComposerPasteStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Composer paste menu",
    component: ChatComposerPasteStoryHost,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  const MENU = '[data-testid="reference-paste-menu"]';

  const editorOf = (canvasElement: HTMLElement) => {
    const editor = canvasElement.querySelector<HTMLElement>('[contenteditable="true"]');
    if (!editor) throw new Error("The composer editor was not rendered");

    return editor;
  };

  const sentCount = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll('ol[aria-label="Sent messages"] li p + p').length;

  const pasteLink = async ({ canvasElement }: PlayContext) => {
    const editor = editorOf(canvasElement);
    const clipboardData = new DataTransfer();

    await userEvent.click(editor);
    clipboardData.setData("text/plain", STORY_REFERENCED_ISSUE.url ?? "");
    editor.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
    await waitFor(() => expect(document.querySelector(MENU)).not.toBeNull(), SETTLE);
  };

  const pickThenSend = async (context: PlayContext) => {
    await pasteLink(context);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.querySelector(MENU)).toBeNull(), SETTLE);
    await expect(sentCount(context.canvasElement)).toBe(0);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(sentCount(context.canvasElement)).toBe(1), SETTLE);
  };
</script>

<Story name="Paste menu open, dark" args={{ theme: "dark" }} play={pasteLink} />

<Story name="Paste menu open, light" args={{ theme: "light" }} play={pasteLink} />

<Story name="Paste sheet open, phone" args={{ theme: "dark" }} globals={PHONE} play={pasteLink} />

<Story
  name="Enter picks the chip, the next Enter sends"
  args={{ theme: "dark" }}
  play={pickThenSend}
/>

<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CreateNewPostReplyStoryHost from "./CreateNewPostReplyStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply composer keyboard",
    component: CreateNewPostReplyStoryHost,
    args: { state: "empty" },
    parameters: { layout: "fullscreen" },
  });

  const pressArrowUp = async (canvasElement: HTMLElement) => {
    const editor = canvasElement.querySelector<HTMLElement>('[contenteditable="true"]');
    if (!editor) throw new Error("Reply editor was not rendered");

    await userEvent.click(editor);
    await userEvent.keyboard("{ArrowUp}");
  };

  const editLastReply = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await pressArrowUp(canvasElement);
    await waitFor(async () => {
      await expect(within(canvasElement).getByText("Editing the latest reply")).toBeVisible();
    });
  };

  const quoteStaysInComposer = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Insert quote-only draft" }));
    await expect(canvas.getByText("The launch is ready.")).toBeVisible();
    await pressArrowUp(canvasElement);
    await expect(canvas.queryByText("Editing the latest reply")).not.toBeInTheDocument();
  };
</script>

<Story name="Target loading" args={{ state: "loading" }} />
<Story name="Target error" args={{ state: "error" }} />
<Story name="Empty composer edits the latest reply" play={editLastReply} />
<Story
  name="Populated thread keeps a quote-only draft"
  args={{ state: "populated" }}
  play={quoteStaysInComposer}
/>

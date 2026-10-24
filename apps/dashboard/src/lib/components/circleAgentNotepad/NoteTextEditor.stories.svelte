<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { NOTE_TEXT_MAX_LENGTH } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import NoteTextEditor from "./NoteTextEditor.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle agent/Note text editor",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const NOTE = "Check back with Noah on the Stripe webhook retries once the fix ships.";

  const NEAR_LIMIT =
    `${"The launch checklist lives in Bookmarks. ".repeat(9)}Keep it current.`.slice(
      0,
      NOTE_TEXT_MAX_LENGTH - 12,
    );

  const onSave = fn();
  const onCancel = fn();

  const field = (canvasElement: HTMLElement) =>
    within(canvasElement).getByRole("textbox", { name: m.circle_agent_notepad_note_text_label() });

  const savesTrimmedText = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.clear(field(canvasElement));
    await userEvent.type(field(canvasElement), "  Noah confirmed the retry fix shipped.  ");
    await userEvent.click(canvas.getByRole("button", { name: m.circle_agent_notepad_note_save() }));
    await expect(onSave).toHaveBeenCalledWith("Noah confirmed the retry fix shipped.");
  };

  const blocksEmptySave = async ({ canvasElement }: PlayContext) => {
    await userEvent.clear(field(canvasElement));
    await expect(
      within(canvasElement).getByRole("button", { name: m.circle_agent_notepad_note_save() }),
    ).toBeDisabled();
  };

  const escapeCancels = async ({ canvasElement }: PlayContext) => {
    await userEvent.type(field(canvasElement), "{Escape}");
    await expect(onCancel).toHaveBeenCalled();
  };
</script>

<Story name="Populated, dark" play={savesTrimmedText}>
  <PrimitiveStoryFrame theme="dark">
    <div class="w-[400px] max-w-full">
      <NoteTextEditor initialText={NOTE} {onSave} {onCancel} />
    </div>
  </PrimitiveStoryFrame>
</Story>

<Story name="Populated, light" play={escapeCancels}>
  <PrimitiveStoryFrame theme="light">
    <div class="w-[400px] max-w-full">
      <NoteTextEditor initialText={NOTE} {onSave} {onCancel} />
    </div>
  </PrimitiveStoryFrame>
</Story>

<Story name="Empty draft can't be saved, dark" play={blocksEmptySave}>
  <PrimitiveStoryFrame theme="dark">
    <div class="w-[400px] max-w-full">
      <NoteTextEditor initialText={NOTE} {onSave} {onCancel} />
    </div>
  </PrimitiveStoryFrame>
</Story>

<Story name="Near the limit shows what's left, dark">
  <PrimitiveStoryFrame theme="dark">
    <div class="w-[400px] max-w-full">
      <NoteTextEditor initialText={NEAR_LIMIT} {onSave} {onCancel} />
    </div>
  </PrimitiveStoryFrame>
</Story>

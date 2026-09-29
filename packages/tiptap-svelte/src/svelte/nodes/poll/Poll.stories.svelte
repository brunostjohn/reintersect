<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import PollStoryHarness from "./PollStoryHarness.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Poll", component: PollStoryHarness });
  const validate = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("textbox", { name: "Question" }));
    await userEvent.tab();
    await expect(canvas.queryByText("Add a question before publishing.")).toBeNull();
    canvasElement.tabIndex = -1;
    canvasElement.focus();
    await expect(await canvas.findByText("Add a question before publishing.")).toBeVisible();
  };
  const responses = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByText("View responses"));
  };
</script>

<Story name="Blank draft" args={{ scenario: "blank" }} />
<Story name="Draft" args={{ scenario: "draft" }} />
<Story name="Draft validation" args={{ scenario: "validation" }} play={validate} />
<Story name="Twenty options" args={{ scenario: "limit" }} />
<Story name="Draft deadline" args={{ scenario: "deadline" }} />
<Story name="Unanswered" args={{ scenario: "empty" }} />
<Story name="Responses" args={{ scenario: "voted", selected: true }} play={responses} />
<Story
  name="Responses in a reply thread"
  args={{ scenario: "voted", selected: true, surface: "thread" }}
  play={responses}
/>
<Story name="Multiple unanswered" args={{ scenario: "empty", multiple: true }} />
<Story
  name="Multiple answers"
  args={{ scenario: "voted", multiple: true, selected: true }}
  play={responses}
/>
<Story name="Closed without responses" args={{ scenario: "closed", withoutResponses: true }} />
<Story name="Closed" args={{ scenario: "closed", selected: true }} />
<Story name="Inactive snapshot" args={{ scenario: "inactive", selected: true }} />
<Story name="Loading" args={{ scenario: "loading" }} />
<Story name="Error" args={{ scenario: "error" }} />
<Story
  name="Long content narrow"
  args={{ scenario: "voted", longContent: true, narrow: true, multiple: true }}
/>

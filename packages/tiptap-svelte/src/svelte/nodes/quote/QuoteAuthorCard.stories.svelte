<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import QuoteAuthorCardStoryHarness from "./QuoteAuthorCardStoryHarness.svelte";

  const { Story } = defineMeta({ title: "Tiptap/Nodes/Quote/Author card" });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const CARD_LABEL = m.member_card_label({ name: "Ada Lovelace" });

  const hoverAuthor = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        '[data-quote-author-card="member-ada"]',
      );

      expect(found).not.toBeNull();

      return found as HTMLElement;
    });

    await userEvent.hover(trigger);

    return within(document.body).findByRole("dialog", { name: CARD_LABEL }, { timeout: 3000 });
  };
</script>

<Story
  name="Member author"
  play={async (context) => {
    const card = await hoverAuthor(context);

    await expect(within(card).getByText("Ada Lovelace")).toBeVisible();
  }}
>
  <QuoteAuthorCardStoryHarness person="populated" />
</Story>

<Story
  name="Person loading"
  play={async (context) => {
    const card = await hoverAuthor(context);

    await expect(within(card).queryByText("Ada Lovelace")).toBeNull();
    await expect(within(card).queryByRole("alert")).toBeNull();
  }}
>
  <QuoteAuthorCardStoryHarness person="loading" />
</Story>

<Story
  name="Person failed to load"
  play={async (context) => {
    const card = await hoverAuthor(context);

    await expect(within(card).getByRole("alert")).toHaveTextContent(
      m.mentions_error_card_title(),
    );
  }}
>
  <QuoteAuthorCardStoryHarness person="error" />
</Story>

<Story
  name="Person unavailable"
  play={async (context) => {
    const card = await hoverAuthor(context);

    await expect(
      within(card).getByText(m.circles_reference_person_unavailable()),
    ).toBeVisible();
  }}
>
  <QuoteAuthorCardStoryHarness person="unavailable" />
</Story>

<Story
  name="Agent author"
  play={async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.common_labels_reintersect());
    await expect(canvasElement.querySelector("[data-quote-author-card]")).toBeNull();
  }}
>
  <QuoteAuthorCardStoryHarness person="populated" author="agent" />
</Story>

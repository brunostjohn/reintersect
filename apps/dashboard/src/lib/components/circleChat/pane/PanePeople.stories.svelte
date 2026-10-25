<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import PanePeoplePlayground from "./PanePeoplePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane people",
    component: PanePeoplePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const openPeople = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: /people in this conversation/i }),
    );
  };

  const marksTheGuessedWait = async (context: PlayContext) => {
    await openPeople(context);
    await waitFor(() =>
      expect(
        context.canvasElement.ownerDocument.body.querySelectorAll("[data-pane-person-probable]"),
      ).toHaveLength(1),
    );
    expect(
      within(context.canvasElement.ownerDocument.body).getAllByText(m.people_card_external()),
    ).toHaveLength(2);
  };

  const leavesConfirmedWaitsUnmarked = async (context: PlayContext) => {
    await openPeople(context);
    await waitFor(() =>
      expect(
        within(context.canvasElement.ownerDocument.body).getAllByText(m.people_card_external()),
      ).toHaveLength(2),
    );
    expect(
      context.canvasElement.ownerDocument.body.querySelector("[data-pane-person-probable]"),
    ).toBeNull();
  };

  const showsLongNamesWhole = async (context: PlayContext) => {
    await openPeople(context);

    const name = await within(context.canvasElement.ownerDocument.body).findByRole("button", {
      name: "Dana Whitfield-Montgomery",
    });

    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  };
</script>

<Story
  name="Probably waiting on someone outside, dark"
  args={{ probable: true, theme: "dark" }}
  play={marksTheGuessedWait}
/>

<Story
  name="Probably waiting on someone outside, light"
  args={{ probable: true, theme: "light" }}
  play={marksTheGuessedWait}
/>

<Story
  name="Waiting on people outside, dark"
  args={{ theme: "dark" }}
  play={leavesConfirmedWaitsUnmarked}
/>

<Story
  name="Probably waiting on someone outside, phone"
  args={{ probable: true, theme: "dark" }}
  globals={PHONE}
  play={openPeople}
/>

<Story
  name="Long names, dark"
  args={{ probable: true, longNames: true, theme: "dark" }}
  play={showsLongNamesWhole}
/>

<Story
  name="Long names, light"
  args={{ probable: true, longNames: true, theme: "light" }}
  play={showsLongNamesWhole}
/>

<Story
  name="Long names, phone"
  args={{ probable: true, longNames: true, theme: "dark" }}
  globals={PHONE}
  play={showsLongNamesWhole}
/>

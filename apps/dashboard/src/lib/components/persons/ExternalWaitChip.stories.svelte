<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ExternalWaitChipPlayground from "./ExternalWaitChipPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/People/Waiting on chip",
    component: ExternalWaitChipPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const body = (context: PlayContext) => within(context.canvasElement.ownerDocument.body);

  const openMenu = async (context: PlayContext) => {
    const canvas = within(context.canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /waiting on sam lee/i }));
    await waitFor(() => expect(body(context).getByRole("menu")).toBeVisible());
  };

  const openAbout = async (context: PlayContext) => {
    await openMenu(context);
    await userEvent.click(body(context).getByRole("menuitem", { name: /about sam lee/i }));
    await waitFor(() =>
      expect(body(context).getByRole("dialog", { name: /about sam lee/i })).toBeVisible(),
    );
  };

  const closeAbout = async (context: PlayContext) => {
    await openAbout(context);
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        within(context.canvasElement).getByRole("button", { name: /waiting on sam lee/i }),
      ).toHaveFocus(),
    );
  };

  const answerFails = async (context: PlayContext) => {
    await openMenu(context);
    await userEvent.click(body(context).getByRole("menuitem", { name: /they answered/i }));
    await waitFor(() =>
      expect(body(context).getByText(/couldn't update this wait/i)).toBeVisible(),
    );
  };

  const showsProbable = async (context: PlayContext) => {
    const chip = await within(context.canvasElement).findByRole("button", {
      name: "Waiting on Sam Lee, external, probably",
    });

    expect(chip.querySelector("[data-external-wait-probable]")).toHaveTextContent("probably");
    expect(context.canvasElement.querySelectorAll("[data-external-wait-probable]")).toHaveLength(1);
  };

  const openPeople = async (context: PlayContext) => {
    const canvas = within(context.canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: /people in this conversation/i }),
    );
    await waitFor(() => expect(body(context).getByText("Dana Whitfield")).toBeVisible());
  };
</script>

<Story name="Waiting only on externals, dark" args={{ theme: "dark" }} />

<Story name="Waiting only on externals, light" args={{ theme: "light" }} />

<Story
  name="Waiting on a member and an external, dark"
  args={{ theme: "dark", withMember: true }}
/>

<Story name="Menu open, dark" args={{ theme: "dark" }} play={openMenu} />

<Story name="Menu open, light" args={{ theme: "light" }} play={openMenu} />

<Story name="About Sam Lee opens the card, dark" args={{ theme: "dark" }} play={openAbout} />

<Story
  name="Closing the card returns focus to the chip, dark"
  args={{ theme: "dark" }}
  play={closeAbout}
/>

<Story
  name="Couldn't update the wait, dark"
  args={{ theme: "dark", failActions: true }}
  play={answerFails}
/>

<Story
  name="Pane people list with externals, dark"
  args={{ theme: "dark", scenario: "people" }}
  play={openPeople}
/>

<Story
  name="Pane people list with externals, light"
  args={{ theme: "light", scenario: "people" }}
  play={openPeople}
/>

<Story name="Status chip in lists, dark" args={{ theme: "dark", scenario: "statusChip" }} />

<Story name="Status chip in lists, light" args={{ theme: "light", scenario: "statusChip" }} />

<Story
  name="Probably waiting on someone outside, dark"
  args={{ theme: "dark", probable: true }}
  play={showsProbable}
/>

<Story
  name="Probably waiting on someone outside, light"
  args={{ theme: "light", probable: true }}
/>

<Story
  name="Probably waiting on someone outside, with a member, dark"
  args={{ theme: "dark", probable: true, withMember: true }}
/>

<Story
  name="Status chip in lists, probably, dark"
  args={{ theme: "dark", scenario: "statusChip", probable: true }}
/>

<Story
  name="Status chip in lists, probably, light"
  args={{ theme: "light", scenario: "statusChip", probable: true }}
/>

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} play={openAbout} />

<Story
  name="Phone, probably waiting on someone outside, dark"
  args={{ theme: "dark", probable: true }}
  globals={PHONE}
/>

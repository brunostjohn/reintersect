<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ExternalPromiseRowPlayground from "./ExternalPromiseRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/People/External promise row",
    component: ExternalPromiseRowPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const body = (context: PlayContext) => within(context.canvasElement.ownerDocument.body);

  const sentItFails = async (context: PlayContext) => {
    const [first] = await within(context.canvasElement).findAllByText(/they sent it/i);

    if (first !== undefined) await userEvent.click(first);
    await waitFor(() =>
      expect(body(context).getByText(/couldn't update this promise/i)).toBeVisible(),
    );
  };

  const probableMarks = (context: PlayContext) =>
    context.canvasElement.querySelectorAll("[data-external-promise-probable]");

  const marksProbable = async (context: PlayContext) => {
    await waitFor(() => expect(probableMarks(context)).toHaveLength(2));
    expect(probableMarks(context)[0]).toHaveTextContent("probably");
  };

  const openOwner = async (context: PlayContext) => {
    const [first] = await within(context.canvasElement).findAllByRole("button", {
      name: "Sam Lee",
    });

    if (first !== undefined) await userEvent.click(first);
    await waitFor(() =>
      expect(body(context).getByRole("dialog", { name: /about sam lee/i })).toBeVisible(),
    );
  };
</script>

<Story name="With the owner, dark" args={{ theme: "dark" }} />

<Story name="With the owner, light" args={{ theme: "light" }} />

<Story name="Owner opens the Person card, dark" args={{ theme: "dark" }} play={openOwner} />

<Story name="In the Person card, dark" args={{ theme: "dark", scenario: "card" }} />

<Story name="Read only, dark" args={{ theme: "dark", scenario: "peek" }} />

<Story
  name="Couldn't update the promise, dark"
  args={{ theme: "dark", failActions: true }}
  play={sentItFails}
/>

<Story name="Probable owner, dark" args={{ theme: "dark", probable: true }} play={marksProbable} />

<Story name="Probable owner, light" args={{ theme: "light", probable: true }} />

<Story
  name="Probable owner in the Person card, dark"
  args={{ theme: "dark", scenario: "card", probable: true }}
/>

<Story
  name="Probable owner, read only, light"
  args={{ theme: "light", scenario: "peek", probable: true }}
/>

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story
  name="Phone, probable owner, dark"
  args={{ theme: "dark", probable: true }}
  globals={PHONE}
/>

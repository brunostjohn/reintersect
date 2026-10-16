<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import IntegrationMessageActionItemsStoryHarness from "./IntegrationMessageActionItemsStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/App message actions",
    component: IntegrationMessageActionItemsStoryHarness,
    parameters: { layout: "fullscreen" },
  });

  const runFirstAction = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("menuitem", { name: /File a ticket/ }));
  };
</script>

<Story
  name="Populated"
  args={{ outcome: "replied" }}
  play={async () => {
    const body = within(document.body);

    await expect(await body.findByRole("menuitem", { name: /File a ticket/ })).toBeTruthy();
    await expect(body.queryByText("Sends this thread")).toBeNull();
  }}
/>

<Story name="Empty" args={{ empty: true }} />

<Story name="Circle loading" args={{ circle: "loading" }} />

<Story name="Connect circle" args={{ circle: "connect" }} />

<Story
  name="App replied"
  args={{ outcome: "replied" }}
  play={async () => {
    await runFirstAction();
    await expect(within(document.body).queryByText("Acme Tracker replied")).toBeNull();
  }}
/>

<Story
  name="Rejected"
  args={{ outcome: "rejected" }}
  play={async () => {
    await runFirstAction();
    await waitFor(() =>
      expect(within(document.body).getByText("Acme Tracker no longer offers this action.")).toBeTruthy(),
    );
  }}
/>

<Story
  name="More than four actions"
  args={{ outcome: "replied", many: true }}
  play={async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("menuitem", { name: /Apps/ }));
    await waitFor(() => expect(body.getByText("Acme CRM")).toBeTruthy());
  }}
/>

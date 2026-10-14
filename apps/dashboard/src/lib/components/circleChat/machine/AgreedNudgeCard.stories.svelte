<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import AgreedNudgePlayground from "./AgreedNudgePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/Agreed nudge",
    component: AgreedNudgePlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const overlays = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const makeItADecision = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Make it a decision" }));
    await waitFor(() => expect(canvas.getByText("Writing the decision…")).toBeVisible());
    await expect(canvasElement.querySelector("[data-agreed-statement]")).toBeVisible();
  };

  const failToConfirm = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Make it a decision" }));
    await waitFor(() =>
      expect(
        overlays(canvasElement).getByText("Couldn't start the decision. Try again."),
      ).toBeVisible(),
    );
    await expect(canvas.queryByText("Writing the decision…")).toBeNull();
  };

  const openMore = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /more conversations sound/ }));
    const item = await overlays(canvasElement).findByRole("menuitem", {
      name: /Launch checklist/,
    });
    await waitFor(() => expect(item).toBeVisible());
  };

  const notYet = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Not yet" }));
    await waitFor(() => expect(canvas.getByText("Launch checklist for Tuesday")).toBeVisible());
  };

  const sendAway = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Send the nudge away" }));
    await waitFor(() => expect(canvasElement.querySelector("[data-agreed-nudge]")).toBeNull());
    await userEvent.click(await canvas.findByRole("button", { name: "Bring the nudge back" }));
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-agreed-statement]")).toBeVisible(),
    );
  };
</script>

<Story name="One, dark" args={{ variant: "one", theme: "dark" }} />

<Story name="One, light" args={{ variant: "one", theme: "light" }} />

<Story name="One, phone" args={{ variant: "one", theme: "dark" }} globals={PHONE} />

<Story name="Several, dark" args={{ variant: "several", theme: "dark" }} />

<Story name="Several, light" args={{ variant: "several", theme: "light" }} />

<Story name="Several, phone" args={{ variant: "several", theme: "dark" }} globals={PHONE} />

<Story name="More list open" args={{ variant: "several", theme: "dark" }} play={openMore} />

<Story
  name="Not yet shows the next one"
  args={{ variant: "several", theme: "dark" }}
  play={notYet}
/>

<Story name="Confirming, dark" args={{ variant: "one", theme: "dark" }} play={makeItADecision} />

<Story name="Confirming, light" args={{ variant: "one", theme: "light" }} play={makeItADecision} />

<Story
  name="Confirming, phone"
  args={{ variant: "one", theme: "dark" }}
  globals={PHONE}
  play={makeItADecision}
/>

<Story
  name="Motion: arrive, confirm, leave"
  args={{ variant: "several", theme: "dark", replay: true }}
/>

<Story
  name="Motion: leaves and comes back"
  args={{ variant: "one", theme: "dark", replay: true }}
  play={sendAway}
/>

<Story name="Writing the decision after a reload" args={{ variant: "writing", theme: "dark" }} />

<Story
  name="Failure toast"
  args={{ variant: "one", theme: "dark", failConfirm: true }}
  play={failToConfirm}
/>

<Story name="No statement shows the evidence" args={{ variant: "noStatement", theme: "dark" }} />

<Story name="Long title and statement, dark" args={{ variant: "long", theme: "dark" }} />

<Story
  name="Long title and statement, phone"
  args={{ variant: "long", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Nothing agreed renders nothing" args={{ variant: "empty", theme: "dark" }} />

<Story name="Loading renders nothing" args={{ variant: "loading", theme: "dark" }} />

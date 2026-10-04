<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import PersonEmailDialog from "./PersonEmailDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Person email dialog",
    component: PersonEmailDialog,
    args: { onSave: () => undefined, onClose: () => undefined },
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;
</script>

<Story name="Add" args={{ target: { name: "Alan Turing", email: "" } }} />

<Story name="Change" args={{ target: { name: "Grace Hopper", email: "grace@hopper.dev" } }} />

<Story
  name="Invalid address"
  args={{ target: { name: "Alan Turing", email: "" } }}
  play={async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.type(await body.findByRole("textbox", { name: "Email" }), "alan@{Enter}");
  }}
/>

<Story name="Phone drawer" args={{ target: { name: "Alan Turing", email: "" } }} globals={PHONE} />

<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import { ACME } from "./consentFixtures";
  import InstallKindChoice from "./InstallKindChoice.svelte";

  const onchange = fn();

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Install kind choice",
    component: InstallKindChoice,
    args: { kind: "workspace", workspaceName: ACME.name, onchange },
  });
</script>

<Story
  name="Whole workspace"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onchange.mockClear();
    await expect(canvas.getByRole("radio", { name: /Everyone in Acme/ })).toBeChecked();
    await userEvent.click(canvas.getByRole("radio", { name: /Just me/ }));
    await expect(onchange).toHaveBeenCalledWith("dev");
  }}
/>

<Story name="Just me" args={{ kind: "dev" }} />

<Story name="Disabled" args={{ disabled: true }} />

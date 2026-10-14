<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import OrgPickerHeaderPlayground from "./OrgPickerHeaderPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Workspace picker",
    component: OrgPickerHeaderPlayground,
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const onlySearchBesideTheWorkspace = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("button", { name: m.common_actions_search() })).toBeVisible();
  };
</script>

<Story name="Populated" play={onlySearchBesideTheWorkspace} />
<Story name="Dark" args={{ theme: "dark" }} play={onlySearchBesideTheWorkspace} />
<Story name="Phone" globals={PHONE} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="With logos" args={{ logos: true }} />

<Story name="Long workspace name" args={{ workspaceName: "Reintersect product and engineering" }} />

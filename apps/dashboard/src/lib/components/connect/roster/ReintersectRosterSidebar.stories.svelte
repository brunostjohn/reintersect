<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ReintersectRosterPlayground from "./ReintersectRosterPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Reintersect sidebar roster",
    component: ReintersectRosterPlayground,
    args: { sidebar: true },
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  name="Populated"
  args={{ state: "populated" }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = await canvas.findByRole("list", {
      name: m.connect_roster_list_label_reintersect({ name: "Acme" }),
    });

    await expect(within(list).getAllByRole("listitem")).toHaveLength(8);
    await expect(
      canvas.getByRole("link", { name: m.connect_roster_reintersect_show_all() }),
    ).toHaveAttribute("href", "/settings/circle/acme-partners/members");
  }}
/>
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Cached, awaiting server" args={{ state: "cached" }} />
<Story name="All connected circles" args={{ state: "multiple-peers" }} />
<Story name="Count cap" args={{ state: "many" }} />
<Story name="Long names" args={{ state: "long-names" }} />
<Story name="Finding connected circles" args={{ state: "peers-loading" }} />
<Story name="Connection query error" args={{ state: "peers-error" }} />
<Story name="Disconnected" args={{ state: "disconnected" }} />
<Story
  name="Phone"
  args={{ state: "long-names" }}
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>

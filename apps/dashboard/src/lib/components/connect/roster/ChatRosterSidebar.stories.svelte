<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ChatRosterSidebarPlayground from "./ChatRosterSidebarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Sidebar chat roster",
    component: ChatRosterSidebarPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile1", isRotated: false } };
  const SIDEBAR_LIMIT = 8;

  const expectNoRoster = async (canvasElement: HTMLElement) => {
    await expect(within(canvasElement).queryByTestId("circle-sidebar-chat-roster")).toBeNull();
  };
</script>

<Story
  name="Discord"
  args={{ state: "populated", provider: "discord" }}
  play={async ({ canvasElement }) => {
    const group = within(await within(canvasElement).findByTestId("circle-sidebar-chat-roster"));
    const list = group.getByRole("list", { name: m.connect_roster_list_label_discord() });
    const rows = within(list).getAllByRole("listitem");
    const showAll = group.getByRole("link", {
      name: m.connect_roster_sidebar_show_all({ count: 14 }),
    });

    await expect(group.getByText(m.connect_roster_title_discord({ name: "Acme" }))).toBeVisible();
    await expect(rows).toHaveLength(SIDEBAR_LIMIT + 1);
    await expect(list.querySelectorAll("svg.lucide-discord")).toHaveLength(SIDEBAR_LIMIT);
    await expect(showAll.getAttribute("href")).toMatch(/\/settings\/circle\/acme-partners\/members$/u);
  }}
/>

<Story
  name="Slack"
  args={{ state: "populated", provider: "slack" }}
  play={async ({ canvasElement }) => {
    const group = within(await within(canvasElement).findByTestId("circle-sidebar-chat-roster"));

    await expect(group.getByText(m.connect_roster_title_slack({ name: "Acme" }))).toBeVisible();
    await expect(group.getAllByRole("listitem")[0]?.querySelector("svg.lucide-slack")).not.toBeNull();
  }}
/>

<Story
  name="Few people, no show all"
  args={{ state: "few" }}
  play={async ({ canvasElement }) => {
    const group = within(await within(canvasElement).findByTestId("circle-sidebar-chat-roster"));

    await expect(group.getAllByRole("listitem")).toHaveLength(5);
    await expect(group.queryByRole("link")).toBeNull();
  }}
/>

<Story name="Long names" args={{ state: "long-names" }} />

<Story
  name="Many people"
  args={{ state: "many" }}
  play={async ({ canvasElement }) => {
    const group = within(await within(canvasElement).findByTestId("circle-sidebar-chat-roster"));

    await expect(
      group.getByRole("link", { name: m.connect_roster_sidebar_show_all({ count: 1000 }) }),
    ).toBeVisible();
  }}
/>

<Story name="Phone" args={{ state: "populated" }} globals={PHONE_VIEWPORT} />

<Story
  name="Loading renders nothing"
  args={{ state: "loading" }}
  play={async ({ canvasElement }) => expectNoRoster(canvasElement)}
/>

<Story
  name="Empty roster renders nothing"
  args={{ state: "empty" }}
  play={async ({ canvasElement }) => expectNoRoster(canvasElement)}
/>

<Story
  name="Disconnected channel renders nothing"
  args={{ state: "frozen" }}
  play={async ({ canvasElement }) => expectNoRoster(canvasElement)}
/>

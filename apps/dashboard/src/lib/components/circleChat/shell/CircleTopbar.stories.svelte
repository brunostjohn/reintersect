<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import CircleTopbarPlayground from "./CircleTopbarPlayground.svelte";
  import { STORY_TOPBAR_MEMBERS, storyPage, topbarActionOrder } from "./shellStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Topbar",
    component: CircleTopbarPlayground,
    parameters: { layout: "fullscreen", ...storyPage("chat") },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const aboutButton = (canvasElement: HTMLElement) =>
    within(canvasElement).getByRole("button", { name: m.circle_about_label({ name: "Product" }) });

  const PAGE_ACTIONS = ["members", "bookmarks", "about"];

  const actionsInOrder =
    (expected: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(topbarActionOrder(canvasElement)).toEqual(expected);
    };

  const showsAboutOpen = async ({ canvasElement }: PlayContext) => {
    await expect(aboutButton(canvasElement)).toHaveAttribute("aria-expanded", "true");
    await actionsInOrder(PAGE_ACTIONS)({ canvasElement });
  };

  const showsCappedCount = async ({ canvasElement }: PlayContext) => {
    const members = within(canvasElement).getByRole("link", {
      name: m.circle_chat_shell_topbar_members_capped({ count: 99 }),
    });

    await expect(members).toHaveTextContent(m.common_counts_capped({ count: 99 }));
  };

  const togglesAbout = async ({ canvasElement }: PlayContext) => {
    const button = aboutButton(canvasElement);

    await expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(button);
    await expect(button).toHaveAttribute("aria-expanded", "false");
  };

  const showsPhoneActions = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole("heading", { level: 1 }).getBoundingClientRect();
    const provider = canvas
      .getByRole("button", { name: "Slack · Connected" })
      .getBoundingClientRect();

    await expect(canvas.getByRole("button", { name: "Slack · Connected" })).toBeVisible();
    await expect(
      Math.abs(title.top + title.height / 2 - provider.top - provider.height / 2),
    ).toBeLessThan(2);
    await expect(provider.left).toBeGreaterThanOrEqual(title.right);
    await expect(provider.left - title.right).toBeLessThanOrEqual(8);
    await expect(
      getComputedStyle(canvas.getByRole("button", { name: "Slack · Connected" })).borderTopWidth,
    ).toBe("0px");
    await expect(canvasElement.querySelector("[data-circle-bookmarks-button]")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: m.circles_actions_more() }));
    await expect(document.querySelector("[data-circle-call-menu-item]")).toBeEnabled();
  };

  const opensMeetingMenu = async ({ canvasElement }: PlayContext) => {
    const trigger = canvasElement.querySelector<HTMLElement>("[data-circle-call-menu]");

    await expect(trigger).not.toBeNull();
    if (trigger) await userEvent.click(trigger);
    await expect(await within(document.body).findByRole("menu")).toBeVisible();
  };

  const showsRecordTooltip = async ({ canvasElement }: PlayContext) => {
    const record = within(canvasElement).getByRole("button", { name: m.calls_room_record() });

    await userEvent.hover(record);
    await expect(record).toHaveAttribute("aria-keyshortcuts", "Alt+R");
  };

  const joinsWhileLive = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(
      canvas.getByRole("button", { name: m.circle_chat_shell_topbar_join_meeting() }),
    ).toHaveAttribute("aria-keyshortcuts", "Alt+R");
    await expect(canvas.queryByRole("button", { name: m.calls_room_record() })).toBeNull();
    await expect(
      canvas.getByRole("button", { name: m.circle_chat_shell_topbar_meeting_live({ count: 3 }) }),
    ).toBeVisible();
  };

  const joinsFromPhoneMenuWhileLive = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: m.circles_actions_more() }),
    );

    const item = document.querySelector("[data-record-room-menu-item]");

    await expect(item).toHaveTextContent(m.circle_chat_shell_topbar_join_meeting());
    await expect(item).not.toHaveTextContent(m.calls_room_record());
    await expect(item).toBeEnabled();
  };

  const showsExternalMembers = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("AC")).toBeVisible();
    await expect(
      canvas.getByRole("link", {
        name: m.circle_chat_shell_topbar_members({ count: STORY_TOPBAR_MEMBERS.length + 3 }),
      }),
    ).toBeVisible();
  };
</script>

<Story name="Populated, dark" args={{ theme: "dark" }} play={actionsInOrder(PAGE_ACTIONS)} />

<Story name="About open, dark" args={{ theme: "dark", aboutOpen: true }} play={showsAboutOpen} />

<Story name="About open, light" args={{ theme: "light", aboutOpen: true }} play={showsAboutOpen} />

<Story name="Toggles About from the header button" args={{ theme: "dark" }} play={togglesAbout} />

<Story name="No bookmarks yet, dark" args={{ theme: "dark", bookmarks: false }} />

<Story name="Populated, light" args={{ theme: "light" }} />

<Story
  name="Connected workspace participants"
  args={{ theme: "dark", externalMembers: true }}
  play={showsExternalMembers}
/>

<Story
  name="Board view, dark"
  args={{ theme: "dark", view: "board" }}
  parameters={storyPage("board")}
  play={actionsInOrder(PAGE_ACTIONS)}
/>

<Story
  name="Busy circle, light"
  args={{ theme: "light", thingsThisWeek: 48, waitingOnYou: "9+" }}
/>

<Story
  name="More than 99 members, dark"
  args={{ theme: "dark", crowd: true }}
  play={showsCappedCount}
/>

<Story name="Waiting on you only, dark" args={{ theme: "dark", thingsThisWeek: 0 }} />

<Story name="Empty circle, dark" args={{ theme: "dark", state: "empty" }} />

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Error, light" args={{ theme: "light", state: "error" }} />

<Story name="Starting a call, dark" args={{ theme: "dark", callPending: true }} />

<Story name="Meeting menu, dark" args={{ theme: "dark" }} play={opensMeetingMenu} />

<Story
  name="Meeting menu while live, dark"
  args={{ theme: "dark", callLive: true }}
  play={opensMeetingMenu}
/>

<Story
  name="Meeting menu while live, light"
  args={{ theme: "light", callLive: true }}
  play={opensMeetingMenu}
/>

<Story name="Record the room tooltip, dark" args={{ theme: "dark" }} play={showsRecordTooltip} />

<Story
  name="Record the room while a meeting is live joins it, dark"
  args={{ theme: "dark", callLive: true }}
  play={joinsWhileLive}
/>

<Story
  name="Record the room while a meeting is live joins it, light"
  args={{ theme: "light", callLive: true }}
  play={joinsWhileLive}
/>

<Story
  name="Narrow container, dark"
  args={{ theme: "dark", narrow: true }}
  play={actionsInOrder(PAGE_ACTIONS)}
/>

<Story
  name="Phone, dark"
  args={{ theme: "dark", placement: "phone", connected: true }}
  globals={PHONE}
  play={showsPhoneActions}
/>

<Story name="Phone, light" args={{ theme: "light", placement: "phone" }} globals={PHONE} />

<Story
  name="Phone menu while a meeting is live joins it, dark"
  args={{ theme: "dark", placement: "phone", callLive: true }}
  globals={PHONE}
  play={joinsFromPhoneMenuWhileLive}
/>

<Story
  name="Phone menu while a meeting is live joins it, light"
  args={{ theme: "light", placement: "phone", callLive: true }}
  globals={PHONE}
  play={joinsFromPhoneMenuWhileLive}
/>

<Story
  name="Phone board view, dark"
  args={{ theme: "dark", placement: "phone", view: "board" }}
  parameters={storyPage("board")}
  globals={PHONE}
/>

<Story
  name="Phone loading, dark"
  args={{ theme: "dark", placement: "phone", state: "loading" }}
  globals={PHONE}
/>

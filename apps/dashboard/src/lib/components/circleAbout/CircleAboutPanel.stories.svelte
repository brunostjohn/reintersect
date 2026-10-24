<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleAboutPanelPlayground from "./CircleAboutPanelPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle about/About panel",
    component: CircleAboutPanelPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const closesPhoneDrawer = async ({ canvasElement }: PlayContext) => {
    const body = within(canvasElement.ownerDocument.body);
    const close = await body.findByRole("button", { name: m.circle_about_close() });
    const bounds = close.getBoundingClientRect();

    await expect(bounds.width).toBeGreaterThanOrEqual(44);
    await expect(bounds.height).toBeGreaterThanOrEqual(44);
    await userEvent.click(close);
    await waitFor(() =>
      expect(body.queryByRole("button", { name: m.circle_about_close() })).toBeNull(),
    );
  };

  const section = (canvasElement: HTMLElement, name: string) =>
    canvasElement.querySelector(`[data-circle-about-section="${name}"]`);

  const showsEverySection = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(section(canvasElement, "members")).not.toBeNull());

    for (const name of ["identity", "bookmarks", "schedules", "members", "connected"]) {
      await expect(section(canvasElement, name)).not.toBeNull();
    }

    await expect(
      within(canvasElement).getByRole("button", { name: m.circles_sidebar_add_member() }),
    ).toBeVisible();
    for (const [name, label] of [
      ["members", m.circles_sidebar_add_member()],
      ["bookmarks", m.circles_bookmarks_add()],
    ]) {
      const panel = section(canvasElement, name);
      const action = within(panel as HTMLElement).getByRole("button", { name: label });

      await expect(action.closest("[data-circle-about-header]")).not.toBeNull();
      await expect(
        within(panel as HTMLElement).getAllByRole("button", { name: label }),
      ).toHaveLength(1);
    }
  };

  const showsEmptyAdminState = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getByRole("link", { name: m.circle_about_add_description() })).toBeVisible(),
    );
    await expect(canvas.getByText(m.circle_about_bookmarks_empty())).toBeVisible();
    await expect(canvas.getByRole("button", { name: m.circles_bookmarks_add() })).toBeVisible();
  };

  const hidesAdminActions = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText(m.circle_about_bookmarks_empty())).toBeVisible());
    await expect(canvas.queryByRole("link", { name: m.circle_about_add_description() })).toBeNull();
    await expect(canvas.queryByRole("button", { name: m.circles_bookmarks_add() })).toBeNull();
  };

  const linksToEveryMember = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-circle-about-all-members]")).not.toBeNull(),
    );
    await expect(
      canvasElement.querySelector("[data-circle-about-all-members]")?.getAttribute("href"),
    ).toMatch(/\/settings\/circle\/launch\/members$/);
    await expect(
      canvasElement.querySelectorAll('[data-circle-about-section="members"] li'),
    ).toHaveLength(12);
  };

  const capsALargeCount = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(
        within(canvasElement).getByRole("link", {
          name: m.circle_about_members_see_all_capped({ count: 99 }),
        }),
      ).toBeVisible(),
    );
    await expect(
      canvasElement.querySelector('[data-circle-about-section="members"] h3 + span'),
    ).toHaveTextContent(m.common_counts_capped({ count: 99 }));
  };

  const offersRetry = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(
        within(canvasElement).getByRole("button", { name: m.common_actions_try_again() }),
      ).toBeVisible(),
    );
  };
</script>

<Story name="Loading, dark" args={{ theme: "dark", state: "loading" }} />

<Story name="Error, dark" args={{ theme: "dark", state: "error" }} play={offersRetry} />

<Story name="Error, light" args={{ theme: "light", state: "error" }} play={offersRetry} />

<Story
  name="Populated, dark"
  args={{ theme: "dark", connected: true, longDescription: true }}
  play={showsEverySection}
/>

<Story
  name="Populated, light"
  args={{ theme: "light", connected: true, longDescription: true }}
  play={showsEverySection}
/>

<Story
  name="More than 12 members, light"
  args={{ theme: "light", connected: true, longDescription: true }}
  play={linksToEveryMember}
/>

<Story
  name="More than 99 members, dark"
  args={{ theme: "dark", crowd: true }}
  play={capsALargeCount}
/>

<Story
  name="Public circle as a member, dark"
  args={{ theme: "dark", role: "member", visibility: "public", banner: "none" }}
/>

<Story
  name="Empty as an admin, dark"
  args={{ theme: "dark", state: "empty", banner: "none" }}
  play={showsEmptyAdminState}
/>

<Story
  name="Empty as a member, light"
  args={{ theme: "light", state: "empty", role: "member", banner: "none" }}
  play={hidesAdminActions}
/>

<Story name="Banner fails to load, dark" args={{ theme: "dark", banner: "broken" }} />

<Story
  name="Phone, dark"
  args={{ theme: "dark", placement: "drawer", connected: true }}
  globals={PHONE}
  play={closesPhoneDrawer}
/>

<Story
  name="Phone, light"
  args={{ theme: "light", placement: "drawer", state: "empty", banner: "none" }}
  globals={PHONE}
  play={closesPhoneDrawer}
/>

<Story
  name="Phone loading, dark"
  args={{ theme: "dark", placement: "drawer", state: "loading" }}
  globals={PHONE}
  play={closesPhoneDrawer}
/>

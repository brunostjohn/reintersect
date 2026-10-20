<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import TeamsCollapsiblePlayground from "./TeamsCollapsiblePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Circles",
    component: TeamsCollapsiblePlayground,
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const badgeOf = (canvasElement: HTMLElement, slug: string) => {
    const badge = canvasElement.querySelector<HTMLElement>(
      `[data-sidebar-activity="circle:${slug}"] [data-sidebar="menu-badge"]`,
    );

    if (badge === null) throw new Error(`Expected the ${slug} circle badge`);

    return badge;
  };

  const mutedShowsBell = async ({ canvasElement }: PlayContext) => {
    const muted = m.common_status_notifications_muted();

    await waitFor(() => expect(within(canvasElement).getAllByLabelText(muted)).toHaveLength(2));

    for (const slug of ["general-0", "random-0"]) {
      const badge = badgeOf(canvasElement, slug);

      await expect(within(badge).getByLabelText(muted)).toBeInTheDocument();
      await expect(badge.textContent?.trim()).toBe("");
    }

    await expect(badgeOf(canvasElement, "product-0").textContent?.trim()).toBe("3");
  };
</script>

<Story name="Unread, activity, read, and muted" play={mutedShowsBell} />
<Story
  name="Mobile circle drawers"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
  play={async ({ canvasElement }) => {
    const row = canvasElement.querySelector<HTMLElement>('[data-sidebar="menu-button"]');
    const action = canvasElement.querySelector<HTMLElement>('[data-sidebar="menu-action"]');

    if (row === null || action === null) throw new Error("Expected a circle row and menu");

    await expect(row.getBoundingClientRect().height).toBe(44);
    await expect(action.getBoundingClientRect().height).toBe(44);
    await expect(action.getBoundingClientRect().top).toBe(row.getBoundingClientRect().top);
  }}
/>
<Story name="Scrollable circles" args={{ scrollable: true }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />

<Story
  name="Tablet unread badge and menu focus"
  globals={{ viewport: { value: "tablet", isRotated: false } }}
  play={async ({ canvasElement }) => {
    const badge = canvasElement.querySelector<HTMLElement>('[data-sidebar="menu-badge"]');
    const action = canvasElement.querySelector<HTMLButtonElement>('[data-sidebar="menu-action"]');
    await expect(badge).toHaveStyle({ opacity: "1" });
    action?.focus();
    await waitFor(() => expect(badge).toHaveStyle({ opacity: "0" }));
    action?.blur();
    await waitFor(() => expect(badge).toHaveStyle({ opacity: "1" }));
  }}
/>

<Story name="Long circle names" args={{ longNames: true }} />

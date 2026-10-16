<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, waitFor, within } from "storybook/test";
  import ExternalCollapsiblePlayground from "$lib/components/ui/sidebar/teams/ExternalCollapsiblePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Membership menu",
    component: ExternalCollapsiblePlayground,
    args: { state: "mixed" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const openMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const circle = await waitFor(() => canvas.getByRole("link", { name: /Acme/ }));
    const { left, top, width, height } = circle.getBoundingClientRect();

    await fireEvent.contextMenu(circle, {
      clientX: left + width / 2,
      clientY: top + height / 2,
    });
    await waitFor(() => body.getByRole("menuitem", { name: new RegExp(m.circles_actions_pin()) }));

    return body;
  };

  const pinAvailable = async (context: PlayContext) => {
    const body = await openMenu(context);

    await expect(body.getByRole("menuitem", { name: m.circles_actions_pin() })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  };

  const pinLimitReached = async (context: PlayContext) => {
    const body = await openMenu(context);

    await expect(
      body.getByRole("menuitem", { name: new RegExp(m.circles_actions_pin()) }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(body.getByText(m.circles_actions_pins_full())).toBeInTheDocument();
  };
</script>

<Story name="Populated, external pin available" play={pinAvailable} />
<Story
  name="External seven-pin allowance full"
  args={{
    pinned: [
      "team-rocicorp",
      "team-hooli-discord",
      "team-northwind",
      "team-hooli",
      "team-launch",
      "team-initech",
      "team-globex",
    ],
  }}
  play={pinLimitReached}
/>
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />

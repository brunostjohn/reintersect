<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import PaneActionsPlayground from "./PaneActionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Pane actions",
    component: PaneActionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE_TIMEOUT = { timeout: 4000 };
  const SETTLE_MS = 400;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const showTop = async ({ canvasElement }: PlayContext) => {
    const page = canvasElement.ownerDocument;
    const scroll = await waitFor(() => {
      const element = page.querySelector<HTMLElement>("[data-circle-pane-scroll]");

      expect(element?.querySelector("[data-vrow-key]")).toBeTruthy();

      return element;
    }, SETTLE_TIMEOUT);

    if (!scroll) return;

    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    scroll.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaY: -scroll.scrollTop }));
    scroll.scrollTop = 0;
    await waitFor(
      () =>
        expect(
          page.querySelector("[data-circle-pane-header]")?.getAttribute("data-pane-header-layout"),
        ).toBe("full"),
      SETTLE_TIMEOUT,
    );
  };

  const openMenu = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() => {
      const button = canvasElement.ownerDocument.querySelector<HTMLElement>(
        "[data-circle-pane-header] [data-conversation-menu]",
      );

      expect(button).not.toBeNull();

      return button;
    });

    if (!trigger) return;

    await userEvent.click(trigger);
    await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
      name: m.common_actions_copy_link(),
    });
  };
</script>

<Story
  name="Undecided, two resources open, dark"
  args={{ theme: "dark", scenario: "discussing", resources: 2 }}
  play={showTop}
/>

<Story
  name="Undecided, two resources open, light"
  args={{ theme: "light", scenario: "discussing", resources: 2 }}
  play={showTop}
/>

<Story name="Decided, dark" args={{ theme: "dark", scenario: "decided" }} play={showTop} />

<Story name="Decided, light" args={{ theme: "light", scenario: "decided" }} play={showTop} />

<Story
  name="Decision loading, dark"
  args={{ theme: "dark", scenario: "decided", decisionLoading: true }}
  play={showTop}
/>

<Story
  name="Decision in progress, dark"
  args={{ theme: "dark", scenario: "discussing", decisionRun: "extracting" }}
  play={showTop}
/>

<Story
  name="Decision in progress, light"
  args={{ theme: "light", scenario: "discussing", decisionRun: "extracting" }}
  play={showTop}
/>

<Story
  name="Decision failed, dark"
  args={{ theme: "dark", scenario: "discussing", decisionRun: "failed" }}
  play={showTop}
/>

<Story
  name="Execute running, dark"
  args={{ theme: "dark", scenario: "discussing", resources: 2, run: true }}
  play={showTop}
/>

<Story
  name="Execute running, light"
  args={{ theme: "light", scenario: "discussing", resources: 2, run: true }}
  play={showTop}
/>

<Story
  name="Read-only connected circle, dark"
  args={{ theme: "dark", scenario: "discussing", resources: 2, readOnly: true }}
  play={showTop}
/>

<Story
  name="Six resources collapsed, dark"
  args={{ theme: "dark", scenario: "discussing", resources: 6 }}
  play={showTop}
/>

<Story name="No resources, dark" args={{ theme: "dark", scenario: "discussing" }} play={showTop} />

<Story
  name="Started as a post, reactions on the opening, dark"
  args={{ theme: "dark", scenario: "startedAsPost", reactions: true, resources: 2 }}
  play={showTop}
/>

<Story
  name="Conversation menu, dark"
  args={{ theme: "dark", scenario: "discussing", resources: 2 }}
  play={openMenu}
/>

<Story
  name="Conversation menu, read-only, dark"
  args={{ theme: "dark", scenario: "discussing", readOnly: true }}
  play={openMenu}
/>

<Story
  name="Phone drawer, dark"
  args={{ theme: "dark", scenario: "discussing", resources: 2, run: true }}
  globals={PHONE}
  play={showTop}
/>

<Story
  name="Phone drawer, light"
  args={{ theme: "light", scenario: "decided", resources: 6 }}
  globals={PHONE}
  play={showTop}
/>

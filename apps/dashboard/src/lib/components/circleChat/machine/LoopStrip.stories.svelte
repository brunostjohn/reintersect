<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import LoopStripPlayground from "./LoopStripPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Machine/Loop strip",
    component: LoopStripPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const focusWaitingOnYou = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const chip = await within(canvasElement).findByRole("button", { name: "1 waiting on you" });

    await userEvent.click(chip);
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  };

  const fadeBelowStrip = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const fade = await waitFor(() => {
      const element = canvasElement.querySelector<HTMLElement>("[data-loop-strip-fade]");

      expect(element).not.toBeNull();

      return element;
    });

    if (!fade) return;

    await expect(getComputedStyle(fade).pointerEvents).toBe("none");
    await expect(fade.getBoundingClientRect().height).toBe(40);
  };

  const hideStrip = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: "Hide catch-up" }));
    await waitFor(() => expect(canvasElement.querySelector("[data-loop-strip]")).toBeNull());
    await expect(canvasElement.querySelector("[data-loop-strip-fade]")).toBeNull();
  };
</script>

<Story name="All counts, dark" args={{ variant: "all", theme: "dark" }} play={fadeBelowStrip} />

<Story name="All counts, light" args={{ variant: "all", theme: "light" }} play={fadeBelowStrip} />

<Story
  name="All counts, phone"
  args={{ variant: "all", theme: "dark" }}
  globals={PHONE}
  play={fadeBelowStrip}
/>

<Story name="Only waiting on you, dark" args={{ variant: "waitingOnly", theme: "dark" }} />

<Story name="Only waiting on you, light" args={{ variant: "waitingOnly", theme: "light" }} />

<Story
  name="Only waiting on you, phone"
  args={{ variant: "waitingOnly", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Chip focuses the chat, dark"
  args={{ variant: "all", theme: "dark", teamId: "team-launch-focus" }}
  play={focusWaitingOnYou}
/>

<Story
  name="Dismissed for the session, dark"
  args={{ variant: "all", theme: "dark", teamId: "team-launch-dismissed" }}
  play={hideStrip}
/>

<Story name="Nothing new renders nothing, dark" args={{ variant: "empty", theme: "dark" }} />

<Story name="Nothing new renders nothing, light" args={{ variant: "empty", theme: "light" }} />

<Story
  name="Nothing new renders nothing, phone"
  args={{ variant: "empty", theme: "dark" }}
  globals={PHONE}
/>

<Story name="First visit renders nothing, dark" args={{ variant: "firstVisit", theme: "dark" }} />

<Story name="Loading renders nothing, dark" args={{ variant: "loading", theme: "dark" }} />

<Story name="Loading renders nothing, light" args={{ variant: "loading", theme: "light" }} />

<Story
  name="Loading renders nothing, phone"
  args={{ variant: "loading", theme: "dark" }}
  globals={PHONE}
/>

<Story name="Error renders nothing, dark" args={{ variant: "error", theme: "dark" }} />

<Story name="Error renders nothing, light" args={{ variant: "error", theme: "light" }} />

<Story
  name="Error renders nothing, phone"
  args={{ variant: "error", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Narrow container hides the label"
  args={{ variant: "all", theme: "dark", width: "narrow" }}
/>

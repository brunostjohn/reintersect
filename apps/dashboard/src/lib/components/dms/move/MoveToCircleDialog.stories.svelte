<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import MoveDialogPlayground from "./MoveDialogPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Move/Dialog",
    component: MoveDialogPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  const dialogState = () =>
    document.querySelector("[data-dm-move-dialog]")?.getAttribute("data-dm-move-dialog");

  const notice = () => document.querySelector("[data-dm-move-notice]")?.textContent?.trim();

  const listsOnlyChatCircles = async () => {
    await waitFor(() => expect(dialogState()).toBe("ready"), SETTLE);
    expect(document.querySelectorAll("[data-dm-move-dialog] [role='radio']")).toHaveLength(4);
    expect(notice()).toBe("");
  };

  const saysWhoIsNotified = async () => {
    await waitFor(() => expect(dialogState()).toBe("ready"), SETTLE);
    expect(notice()).toContain("everyone in");
  };

  const offersNothingWithoutACircle = async () => {
    await waitFor(() => expect(dialogState()).toBe("empty"), SETTLE);
    expect(document.querySelector("[data-dm-move-dialog] [role='radio']")).toBeNull();
    expect(document.querySelector("[data-dm-move-dialog] button[type='submit']")).toBeNull();
  };
</script>

<Story name="With shared circles, dark" args={{ theme: "dark" }} play={listsOnlyChatCircles} />

<Story name="With shared circles, light" args={{ theme: "light" }} />

<Story
  name="One shared circle is picked for you"
  args={{ circles: "one", theme: "dark" }}
  play={saysWhoIsNotified}
/>

<Story
  name="No shared circle"
  args={{ circles: "none", theme: "dark" }}
  play={offersNothingWithoutACircle}
/>

<Story name="Long preview, dark" args={{ preview: "long", theme: "dark" }} />

<Story name="Long preview, light" args={{ preview: "long", theme: "light" }} />

<Story name="Loading" args={{ circles: "loading", theme: "dark" }} />

<Story name="Error" args={{ circles: "error", theme: "dark" }} />

<Story name="Phone drawer" args={{ circles: "one", theme: "dark" }} globals={PHONE} />

<Story
  name="Phone drawer, long preview"
  args={{ preview: "long", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Phone drawer, no shared circle"
  args={{ circles: "none", theme: "dark" }}
  globals={PHONE}
/>

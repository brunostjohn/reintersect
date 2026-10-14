<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import DmChatPlayground from "$lib/components/dms/DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Agreed card",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const showsOnlyADismiss = async ({ canvasElement }: PlayContext) => {
    const card = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-dm-agreed]");
      if (found === null) throw new Error("No Agreed card yet");

      return found;
    }, SETTLE);

    expect(card.querySelectorAll("button:not([data-dm-agreed-statement])")).toHaveLength(1);
  };

  const staysAwayWithoutAnAgreement = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector("[data-chat-message]")).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelector("[data-dm-agreed]")).toBeNull();
  };
</script>

<Story name="Populated, dark" args={{ extras: "agreed", theme: "dark" }} play={showsOnlyADismiss} />

<Story name="Populated, light" args={{ extras: "agreed", theme: "light" }} />

<Story name="Phone" args={{ extras: "agreed", theme: "dark" }} globals={PHONE} />

<Story
  name="Without a statement, the evidence stands in"
  args={{ extras: "agreedWithoutStatement", theme: "dark" }}
/>

<Story
  name="Empty, nothing agreed"
  args={{ extras: "promises", theme: "dark" }}
  play={staysAwayWithoutAnAgreement}
/>

<Story
  name="Loading, the card stays away"
  args={{ extras: "agreed", extrasLoad: "loading", theme: "dark" }}
  play={staysAwayWithoutAnAgreement}
/>

<Story
  name="Error, the card stays away"
  args={{ extras: "agreed", extrasLoad: "error", theme: "dark" }}
  play={staysAwayWithoutAnAgreement}
/>

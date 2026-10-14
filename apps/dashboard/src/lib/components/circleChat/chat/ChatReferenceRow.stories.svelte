<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import ChatReferenceRowPlayground from "./ChatReferenceRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Reference block with its why line",
    component: ChatReferenceRowPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 5000 };

  const blockOf = (canvasElement: HTMLElement) =>
    canvasElement.querySelector(
      '[data-chat-message="ada-shares-issue"] [data-reference-block-branch]',
    );

  const showsWhyLine = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector(
            '[data-chat-message="ada-shares-issue"] [data-reference-why]',
          ),
        ).toHaveTextContent(/Kai's double digests/),
      SETTLE,
    );
  };

  const showsNoWhyLine = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => expect(blockOf(canvasElement)).not.toBeNull(), SETTLE);
    await expect(canvasElement.querySelector("[data-reference-why]")).toBeNull();
  };
</script>

<Story name="Why line, dark" args={{ theme: "dark", why: "ready" }} play={showsWhyLine} />

<Story name="Why line, light" args={{ theme: "light", why: "ready" }} play={showsWhyLine} />

<Story
  name="Why line, phone"
  args={{ theme: "dark", why: "ready" }}
  globals={PHONE}
  play={showsWhyLine}
/>

<Story
  name="Why line still syncing shows the block alone"
  args={{ theme: "dark", why: "loading" }}
  play={showsNoWhyLine}
/>

<Story
  name="Why line sync failed shows the block alone"
  args={{ theme: "dark", why: "error" }}
  play={showsNoWhyLine}
/>

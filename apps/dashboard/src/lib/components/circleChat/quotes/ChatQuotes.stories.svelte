<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatQuotesPlayground from "./ChatQuotesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Quotes/Quote replies",
    component: ChatQuotesPlayground,
    parameters: { layout: "fullscreen" },
  });

  const QUOTED = "did you change the sender name";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const selectQuote = ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const paragraph = canvasElement.querySelector('[data-chat-body="kai-asks"] p');
    const text = paragraph?.firstChild;
    if (!(text instanceof Text)) return;

    const start = text.data.indexOf(QUOTED);
    if (start < 0) return;

    const range = document.createRange();
    range.setStart(text, start);
    range.setEnd(text, start + QUOTED.length);

    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
</script>

<Story name="Quote reply in chat, dark" args={{ scene: "stream", theme: "dark" }} />

<Story name="Quote reply in chat, light" args={{ scene: "stream", theme: "light" }} />

<Story
  name="Quote reply in chat, phone"
  args={{ scene: "stream", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Select text to quote, dark"
  args={{ scene: "select", theme: "dark" }}
  play={selectQuote}
/>

<Story
  name="Select text to quote, light"
  args={{ scene: "select", theme: "light" }}
  play={selectQuote}
/>

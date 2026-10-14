<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import ChatEndSpacePlayground from "./ChatEndSpacePlayground.svelte";
  import CircleChatListPlayground from "./CircleChatListPlayground.svelte";
  import { FAR_REPLY } from "./streamFarReplyFixtures";
  import { streamMessageIdOf } from "./streamStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Chat list",
    component: CircleChatListPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const atHash = (hash: string) => ({
    sveltekit_experimental: {
      state: { page: { url: new URL(`https://app.reintersect.com/circles/launch${hash}`) } },
    },
  });

  const PERMALINK = atHash(`#chat-${streamMessageIdOf("m19")}`);

  interface ReplyJump {
    readonly from: string;
    readonly to: string;
    readonly press: (line: HTMLElement) => Promise<void>;
  }

  const messageRow = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-message="${streamMessageIdOf(id)}"]`);

  const withinScroll = (canvasElement: HTMLElement, row: HTMLElement) => {
    const scroll = canvasElement.querySelector("[data-testid='circle-chat-scroll']");
    if (scroll === null) return false;

    const bounds = scroll.getBoundingClientRect();
    const rect = row.getBoundingClientRect();

    return rect.top >= bounds.top && rect.bottom <= bounds.bottom;
  };

  const jumpsToOriginal =
    ({ from, to, press }: ReplyJump) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const line = await waitFor(
        () => {
          const button = messageRow(canvasElement, from)?.querySelector<HTMLElement>(
            "[data-chat-reply-jump]",
          );
          if (button === null || button === undefined) throw new Error("No reply line yet");

          return button;
        },
        { timeout: 15_000 },
      );

      await press(line);

      await waitFor(
        () => {
          const original = messageRow(canvasElement, to);

          expect(original).not.toBeNull();
          if (original === null) return;

          expect(original.closest("[data-navigation-target]")).not.toBeNull();
          expect(withinScroll(canvasElement, original)).toBe(true);
        },
        { timeout: 8000 },
      );
    };

  const withKeyboard = async (line: HTMLElement) => {
    line.focus();
    await userEvent.keyboard("{Enter}");
  };

  const withClick = (line: HTMLElement) => userEvent.click(line);
</script>

<Story name="Launch week, dark" args={{ theme: "dark" }} />

<Story name="Launch week, light" args={{ theme: "light" }} />

<Story name="Someone typing at the end, dark" args={{ theme: "dark", typers: "one" }} />

<Story name="Reintersect typing at the end, light" args={{ theme: "light", typers: "agent" }} />

<Story name="Opens at the unread divider, dark" args={{ theme: "dark", readThrough: "m53" }} />

<Story name="Opens at the unread divider, light" args={{ theme: "light", readThrough: "m53" }} />

<Story
  name="Permalink highlight with jump to latest"
  args={{ theme: "dark" }}
  parameters={PERMALINK}
/>

<Story name="Attachments among messages, dark" args={{ theme: "dark", rows: "attachments" }} />

<Story name="Attachments among messages, light" args={{ theme: "light", rows: "attachments" }} />

<Story
  name="Attachments among messages, phone"
  args={{ theme: "dark", rows: "attachments" }}
  globals={PHONE}
/>

<Story
  name="Reply line jumps to the original, keyboard"
  args={{ theme: "dark" }}
  play={jumpsToOriginal({ from: "m80", to: "m79", press: withKeyboard })}
/>

<Story
  name="Reply line jumps far up and loads the original"
  args={{ theme: "dark", rows: "farReply" }}
  play={jumpsToOriginal({ ...FAR_REPLY, press: withClick })}
/>

<Story name="Many messages, dark" args={{ theme: "dark", rows: "many" }} />

<Story name="Many messages, phone" args={{ theme: "dark", rows: "many" }} globals={PHONE} />

<Story asChild name="Loading">
  <ChatEndSpacePlayground theme="dark" state="loading" />
</Story>

<Story name="Error" args={{ theme: "dark", state: "error" }} />

<Story name="Empty circle" args={{ theme: "dark", state: "empty" }} />

<Story name="Phone" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Narrow container" args={{ theme: "dark", width: "narrow" }} />

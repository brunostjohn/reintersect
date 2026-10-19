<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor } from "storybook/test";
  import DmChatComposerStoryHost from "./DmChatComposerStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Composer",
    component: DmChatComposerStoryHost,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  const MENTION_MENU = '[data-testid="mention-suggestion-list"]';

  const offered = (selector: string) =>
    document.querySelector<HTMLElement>(`${MENTION_MENU} ${selector}`);

  const typeInEditor = async ({ canvasElement }: PlayContext, text: string) => {
    const editor = canvasElement.querySelector<HTMLElement>('[contenteditable="true"]');
    if (!editor) throw new Error("The DM composer editor was not rendered");

    await userEvent.click(editor);
    await userEvent.keyboard(text);

    return editor;
  };

  const pinsReintersect = (subtitle: string) => async (context: PlayContext) => {
    await typeInEditor(context, "@rein");
    await waitFor(async () => {
      const first = offered("[data-mention-type]");

      await expect(first).toHaveAttribute("data-mention-type", "reintersect");
      await expect(first).toHaveTextContent(subtitle);
    }, SETTLE);
  };

  const convertsTypedMention = async (context: PlayContext) => {
    const editor = await typeInEditor(context, "@reintersect ");

    await waitFor(async () => {
      await expect(editor.querySelector('[data-mention-type="reintersect"]')).toBeVisible();
    }, SETTLE);
  };

  const offersNoReintersect = async (context: PlayContext) => {
    await typeInEditor(context, "@rein");
    await waitFor(async () => {
      await expect(offered('[data-mention-id="team-reinvention"]')).toBeVisible();
    }, SETTLE);
    await expect(offered('[data-mention-type="reintersect"]')).toBeNull();
  };
</script>

<Story name="Empty, dark" args={{ theme: "dark" }} />
<Story name="Empty, light" args={{ theme: "light" }} />
<Story name="Empty, phone" args={{ theme: "dark" }} globals={PHONE} />
<Story
  name="Ready to send, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={async (context) => {
    await typeInEditor(context, "Ready to send from my phone");
  }}
/>

<Story
  name="Mention menu, Reintersect pinned"
  args={{ theme: "dark" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle())}
/>
<Story
  name="Mention menu, Reintersect pinned, light"
  args={{ theme: "light" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle())}
/>
<Story
  name="Mention menu, Reintersect pinned, phone"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={pinsReintersect(m.mentions_reintersect_subtitle())}
/>
<Story
  name="Mention menu, no model connected"
  args={{ model: "none" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle_no_model())}
/>
<Story
  name="Mention menu, model needs sign in"
  args={{ model: "stale" }}
  play={pinsReintersect(m.mentions_reintersect_subtitle_stale())}
/>
<Story name="Typing reintersect and a space makes the mention" play={convertsTypedMention} />
<Story
  name="Note to self, Reintersect not offered"
  args={{ noteToSelf: true }}
  play={offersNoReintersect}
/>

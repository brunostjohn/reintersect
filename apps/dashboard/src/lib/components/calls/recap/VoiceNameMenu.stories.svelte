<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import { PLAY_WAIT, waitUntilShown } from "$lib/components/storyPlay";
  import VoiceNameMenuPlayground from "./VoiceNameMenuPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap/Transcript voice menu",
    component: VoiceNameMenuPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const HANDOFF_WAIT = { timeout: 3000 };

  const TOUCH_ROW_PX = 44;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const openMenu =
    (name: RegExp) =>
    async ({ canvasElement }: PlayContext) => {
      await userEvent.click(await within(canvasElement).findByLabelText(name));
    };

  const merge = async ({ canvasElement }: PlayContext) => {
    await openMenu(/options for priya raman/i)({ canvasElement });
    await userEvent.click(await within(document.body).findByRole("menuitem", { name: /merge/i }));
  };

  const openSheet = async (canvasElement: HTMLElement, name: string) => {
    await userEvent.click(
      await within(canvasElement).findByLabelText(m.calls_recap_voice_menu_label({ name })),
    );

    return within(document.body).findByRole("dialog", { name }, PLAY_WAIT);
  };

  const showsSheet =
    (name: string, actions: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      const sheet = await openSheet(canvasElement, name);
      const rows = within(sheet).getAllByRole("button");

      await expect(document.querySelectorAll("[role=menu]").length).toBe(0);
      await expect(rows.length).toBe(actions.length);
      await expect(
        actions.map((action) => within(sheet).queryAllByRole("button", { name: action }).length),
      ).toEqual(actions.map(() => 1));
      await expect(rows.every((row) => row.getBoundingClientRect().height >= TOUCH_ROW_PX)).toBe(
        true,
      );
      await waitUntilShown(() => rows[0]);
    };

  const showsMenu =
    (name: string, actions: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      await userEvent.click(
        await within(canvasElement).findByLabelText(
          m.calls_recap_voice_menu_label({ name }),
          undefined,
          PLAY_WAIT,
        ),
      );

      const menu = await within(document.body).findByRole("menu", undefined, PLAY_WAIT);
      const items = within(menu).getAllByRole("menuitem");

      await expect(items.map((item) => item.textContent?.trim() ?? "")).toEqual(actions);
      await waitUntilShown(() => items[0]);
    };

  const askWhoTheGuestIs = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByLabelText(
        m.calls_recap_voice_menu_label({ name: "Jordan" }),
        undefined,
        PLAY_WAIT,
      ),
    );
    await userEvent.click(
      await within(document.body).findByRole(
        "menuitem",
        { name: m.calls_recap_guest_whos_this() },
        PLAY_WAIT,
      ),
    );
    await within(document.body).findByRole(
      "dialog",
      { name: m.voice_memos_whos_this() },
      HANDOFF_WAIT,
    );
    await expect(document.querySelectorAll("[role=dialog]").length).toBe(1);
  };

  const mergeFromSheet = async ({ canvasElement }: PlayContext) => {
    const sheet = await openSheet(canvasElement, "Priya Raman");

    await userEvent.click(within(sheet).getByRole("button", { name: m.calls_recap_voice_merge() }));
    await within(document.body).findByRole(
      "dialog",
      { name: m.voice_memos_merge_title({ name: "Priya Raman" }) },
      HANDOFF_WAIT,
    );
    await expect(document.querySelectorAll("[role=dialog]").length).toBe(1);
  };
</script>

<Story name="Transcript with voices, dark" args={{ theme: "dark" }} />

<Story name="Transcript with voices, light" args={{ theme: "light" }} />

<Story
  name="Unnamed voice menu, dark"
  args={{ theme: "dark" }}
  play={openMenu(/options for voice 2/i)}
/>

<Story
  name="Named voice menu, dark"
  args={{ theme: "dark" }}
  play={openMenu(/options for priya raman/i)}
/>

<Story
  name="Probable voice menu, dark"
  args={{ theme: "dark" }}
  play={openMenu(/options for sam lee/i)}
/>

<Story name="Merge with picker, dark" args={{ theme: "dark" }} play={merge} />

<Story name="Phone, transcript with voices, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story
  name="Phone, unnamed voice drawer open, dark"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={showsSheet("Voice 2", [m.calls_recap_voice_rename()])}
/>

<Story
  name="Phone, named voice drawer open, dark"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={showsSheet("Priya Raman", [
    m.calls_recap_voice_not_this_person(),
    m.calls_recap_voice_merge(),
    m.people_card_about({ name: "Priya Raman" }),
  ])}
/>

<Story
  name="Phone, named voice drawer open, light"
  args={{ theme: "light" }}
  globals={PHONE}
  play={showsSheet("Priya Raman", [
    m.calls_recap_voice_not_this_person(),
    m.calls_recap_voice_merge(),
    m.people_card_about({ name: "Priya Raman" }),
  ])}
/>

<Story
  name="Phone, merge with picker drawer open, dark"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={mergeFromSheet}
/>

<Story
  name="Unnamed guest menu, dark"
  args={{ theme: "dark" }}
  play={showsMenu("Jordan", [m.calls_recap_guest_whos_this()])}
/>

<Story
  name="Named guest menu, dark"
  args={{ theme: "dark" }}
  play={showsMenu("Fabia Rossi", [
    m.calls_recap_voice_not_this_person(),
    m.people_card_about({ name: "Fabia Rossi" }),
  ])}
/>

<Story
  name="Who's this picker for a guest, dark"
  args={{ theme: "dark" }}
  play={askWhoTheGuestIs}
/>

<Story
  name="Phone, unnamed guest drawer open, dark"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={showsSheet("Jordan", [m.calls_recap_guest_whos_this()])}
/>

<Story
  name="Phone, named guest drawer open, dark"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={showsSheet("Fabia Rossi", [
    m.calls_recap_voice_not_this_person(),
    m.people_card_about({ name: "Fabia Rossi" }),
  ])}
/>

<Story
  name="Phone, named guest drawer open, light"
  args={{ theme: "light" }}
  globals={PHONE}
  play={showsSheet("Fabia Rossi", [
    m.calls_recap_voice_not_this_person(),
    m.people_card_about({ name: "Fabia Rossi" }),
  ])}
/>

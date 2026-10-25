<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { PLAY_WAIT, waitUntilShown } from "$lib/components/storyPlay";
  import { RECAP_VOICES_ANCHOR } from "./recapVoices";
  import VoiceLabelingPlayground from "./VoiceLabelingPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Recap/Name the voices",
    component: VoiceLabelingPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const click =
    (name: RegExp) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(await within(canvasElement).findByRole("button", { name }));
    };

  const confirmAndWait = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await click(/confirm/i)({ canvasElement });
    await within(canvasElement).findByRole("alert", {}, PLAY_WAIT);
  };

  const opensPickerSheet =
    (button: RegExp, number: number) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await click(button)({ canvasElement });

      const sheet = await within(document.body).findByRole(
        "dialog",
        { name: m.voice_memos_whos_voice({ number }) },
        PLAY_WAIT,
      );

      await expect(document.querySelectorAll("[role=dialog]").length).toBe(1);
      await expect(sheet.closest("[data-vaul-drawer]") !== null).toBe(true);
      await waitUntilShown(() =>
        within(sheet).queryByPlaceholderText(m.voice_memos_picker_search()),
      );
    };

  const showsNamesWhole = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const probable = await within(canvasElement).findByText(/dana whitfield-montgomery/i);

    await expect(probable.scrollWidth).toBeLessThanOrEqual(probable.clientWidth);
  };

  const staysEmpty = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await expect(canvasElement.querySelector(`#${RECAP_VOICES_ANCHOR}`)).toBeNull();
  };

  const noPlayButton = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("button", { name: /who's this/i })).toBeTruthy();
    await expect(canvas.queryByRole("button", { name: /play a clip/i })).toBeNull();
  };

  const sectionArrives = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(
      () => expect(canvasElement.querySelectorAll(`#${RECAP_VOICES_ANCHOR}`).length).toBe(1),
      { timeout: 5000 },
    );
  };
</script>

<Story name="One unknown voice, dark" args={{ scenario: "one", theme: "dark" }} />

<Story name="One unknown voice, light" args={{ scenario: "one", theme: "light" }} />

<Story
  name="Three voices with a probable match, dark"
  args={{ scenario: "three", theme: "dark" }}
/>

<Story
  name="Who's this picker open, dark"
  args={{ scenario: "one", theme: "dark" }}
  play={click(/who's this/i)}
/>

<Story
  name="Someone already named this voice, dark"
  args={{ scenario: "three", theme: "dark", rejection: "named" }}
  play={confirmAndWait}
/>

<Story name="Named while you were here, dark" args={{ scenario: "named", theme: "dark" }} />

<Story
  name="Long names, dark"
  args={{ scenario: "longNames", theme: "dark" }}
  play={showsNamesWhole}
/>

<Story
  name="Long names, light"
  args={{ scenario: "longNames", theme: "light" }}
  play={showsNamesWhole}
/>

<Story
  name="Long names, phone"
  args={{ scenario: "longNames", theme: "dark" }}
  globals={PHONE}
  play={showsNamesWhole}
/>

<Story
  name="Clip loading, dark"
  args={{ scenario: "three", theme: "dark", clip: "loading" }}
  play={click(/play a clip of voice 3/i)}
/>

<Story
  name="Clip failed, dark"
  args={{ scenario: "three", theme: "dark", clip: "fails" }}
  play={click(/play a clip of voice 3/i)}
/>

<Story
  name="No clip saved, dark"
  args={{ scenario: "three", theme: "dark", clip: "none" }}
  play={click(/play a clip of voice 3/i)}
/>

<Story name="No quotes, dark" args={{ scenario: "noQuotes", theme: "dark" }} />

<Story name="Quotes didn't load, dark" args={{ scenario: "quotesFailed", theme: "dark" }} />

<Story
  name="Connected, quotes arrive after the cap, dark"
  args={{ scenario: "connected", segments: "late", theme: "dark" }}
  play={sectionArrives}
/>

<Story
  name="Connected, transcript didn't load, dark"
  args={{ scenario: "connected", segments: "error", theme: "dark" }}
/>

<Story
  name="Connected, ready, dark"
  args={{ scenario: "connected", segments: "ready", theme: "dark" }}
/>

<Story
  name="Connected, recap still being written, dark"
  args={{ scenario: "connected", segments: "ready", pass: "running", theme: "dark" }}
  play={staysEmpty}
/>

<Story
  name="Connected, no clip saved, dark"
  args={{ scenario: "connected", segments: "ready", clip: "none", theme: "dark" }}
  play={noPlayButton}
/>

<Story name="Phone, dark" args={{ scenario: "three", theme: "dark" }} globals={PHONE} />

<Story
  name="Phone, who's this drawer open, dark"
  args={{ scenario: "one", theme: "dark" }}
  globals={PHONE}
  play={opensPickerSheet(/who's this/i, 2)}
/>

<Story
  name="Phone, who's this drawer open, light"
  args={{ scenario: "one", theme: "light" }}
  globals={PHONE}
  play={opensPickerSheet(/who's this/i, 2)}
/>

<Story
  name="Phone, not them drawer open, dark"
  args={{ scenario: "three", theme: "dark" }}
  globals={PHONE}
  play={opensPickerSheet(/not them/i, 3)}
/>

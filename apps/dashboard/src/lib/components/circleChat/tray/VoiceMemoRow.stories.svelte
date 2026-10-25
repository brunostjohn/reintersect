<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { PLAY_WAIT, waitUntilShown } from "$lib/components/storyPlay";
  import VoiceMemoRowPlayground from "./VoiceMemoRowPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Tray/Voice memo",
    component: VoiceMemoRowPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const HANDOFF_WAIT = { timeout: 3000 };

  const TOUCH_ROW_PX = 44;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const openTranscript = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByRole("button", { name: /transcript/i });

    await userEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"), PLAY_WAIT);
  };

  const showsProbableSam = async ({ canvasElement }: PlayContext) => {
    const probably = m.voice_memos_voice_probably({ name: "Sam Lee" });

    await expect((await within(canvasElement).findAllByText(probably)).length).toBeGreaterThan(0);
  };

  const oneFacePerPerson = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelectorAll("[data-voice-memo-face]").length).toBe(2),
      PLAY_WAIT,
    );
    await expect(canvasElement.querySelector("[data-voice-memo-face=probable]")).toBeNull();
  };

  const openUnrecognized = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: /unrecognized/i }),
    );
    await within(document.body).findByRole("menu", {}, PLAY_WAIT);
  };

  const showsUnrecognizedMenu = async (context: PlayContext) => {
    await openUnrecognized(context);
    await expect(document.querySelectorAll("[role=menu] [role=menuitem]").length).toBe(3);
    await waitUntilShown(() =>
      within(document.body).getByRole("menuitem", {
        name: m.voice_memos_might_be({ name: "Priya Raman" }),
      }),
    );
  };

  const openNameVoice = async (context: PlayContext) => {
    await openUnrecognized(context);
    await userEvent.click(
      within(document.body).getByRole("menuitem", {
        name: m.voice_memos_voice_number({ number: 3 }),
      }),
    );
    await within(document.body).findByRole(
      "dialog",
      { name: m.voice_memos_whos_voice({ number: 3 }) },
      HANDOFF_WAIT,
    );
  };

  const openUnrecognizedSheet = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", { name: /unrecognized/i }),
    );

    return within(document.body).findByRole(
      "dialog",
      { name: m.voice_memos_unrecognized_title() },
      PLAY_WAIT,
    );
  };

  const showsUnrecognizedSheet = async (context: PlayContext) => {
    const sheet = await openUnrecognizedSheet(context);
    const voices = within(sheet).getAllByRole("button");

    await expect(document.querySelectorAll("[role=menu]").length).toBe(0);
    await expect(voices.length).toBe(3);
    await expect(
      [
        m.voice_memos_voice_number({ number: 3 }),
        m.voice_memos_might_be({ name: "Priya Raman" }),
        m.voice_memos_voice_number({ number: 5 }),
      ].map((name) => within(sheet).queryAllByRole("button", { name }).length),
    ).toEqual([1, 1, 1]);
    await expect(
      voices.every((voice) => voice.getBoundingClientRect().height >= TOUCH_ROW_PX),
    ).toBe(true);
    await waitUntilShown(() =>
      within(sheet).getByRole("button", { name: m.voice_memos_might_be({ name: "Priya Raman" }) }),
    );
  };

  const nameVoiceFromSheet = async (context: PlayContext) => {
    const sheet = await openUnrecognizedSheet(context);

    await userEvent.click(
      within(sheet).getByRole("button", { name: m.voice_memos_voice_number({ number: 3 }) }),
    );
    await within(document.body).findByRole(
      "dialog",
      { name: m.voice_memos_whos_voice({ number: 3 }) },
      HANDOFF_WAIT,
    );
    await expect(document.querySelectorAll("[role=dialog]").length).toBe(1);
  };

  const offersNoNaming = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const count = m.voice_memos_unrecognized({ count: 3 });

    await expect(await canvas.findByText(count)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /unrecognized/i })).toBeNull();
  };

  const capsTheFaces = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelectorAll("[data-voice-memo-face]").length).toBe(4),
      PLAY_WAIT,
    );
    await expect(canvasElement.querySelector("[data-face-stack-overflow]")?.textContent).toContain(
      "+2",
    );
  };

  const showsFoldedSummary = async (context: PlayContext) => {
    await openTranscript(context);
    await waitFor(
      () => expect(context.canvasElement.querySelectorAll("[data-voice-memo-gist]").length).toBe(1),
      PLAY_WAIT,
    );
    await expect(
      within(context.canvasElement).getByText(m.voice_memos_summary_label()),
    ).toBeVisible();
  };

  const showsFullHeadline = async ({ canvasElement }: PlayContext) => {
    await expect(
      (await within(canvasElement).findAllByText("Dana Whitfield-Montgomery")).length,
    ).toBeGreaterThan(0);

    const summary = canvasElement.querySelector<HTMLElement>("[data-voice-memo-summary]");

    await expect(summary).not.toBeNull();
    await expect(summary?.querySelector(".truncate") ?? null).toBeNull();
  };

  const openSpeedMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /playback speed/i }));
    await within(document.body).findByRole("menu", {}, PLAY_WAIT);
    await expect(document.querySelectorAll("[role=menu] [role=menuitemradio]").length).toBe(4);
  };

  const summaryArrives = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelectorAll("[data-voice-memo-summary]").length).toBe(1),
      { timeout: 4000 },
    );
  };

  const doItFirst = async ({ canvasElement }: PlayContext) => {
    const [first] = await within(canvasElement).findAllByRole("button", {
      name: m.calls_panel_do_it(),
    });

    if (first) await userEvent.click(first);
  };

  const doItStarting = async (context: PlayContext) => {
    await doItFirst(context);
    await waitFor(
      () =>
        expect(context.canvasElement.querySelectorAll("[aria-busy=true]").length).toBeGreaterThan(
          0,
        ),
      PLAY_WAIT,
    );
  };

  const doItStarted = async (context: PlayContext) => {
    await doItFirst(context);
    await expect(
      await within(context.canvasElement).findByText(m.calls_panel_do_it_started()),
    ).toBeVisible();
  };

  const doItFailed = async (context: PlayContext) => {
    await doItFirst(context);
    await expect(
      await within(context.canvasElement).findByRole("button", {
        name: m.calls_panel_do_it_start_failed(),
      }),
    ).toBeVisible();
  };
</script>

<Story name="Loading, dark" args={{ scenario: "loading", theme: "dark" }} />

<Story name="Couldn't load, dark" args={{ scenario: "error", theme: "dark" }} />

<Story name="No memo row yet reads as pending, dark" args={{ scenario: "noRow", theme: "dark" }} />

<Story name="Pending, dark" args={{ scenario: "pending", theme: "dark" }} />

<Story
  name="Summary arrives, dark"
  args={{ scenario: "arrives", theme: "dark" }}
  play={summaryArrives}
/>

<Story name="Summary arrives, light" args={{ scenario: "arrives", theme: "light" }} />

<Story name="Transcribing, light" args={{ scenario: "transcribing", theme: "light" }} />

<Story name="Ready, single voice, dark" args={{ scenario: "single", theme: "dark" }} />

<Story name="Ready, single voice, light" args={{ scenario: "single", theme: "light" }} />

<Story
  name="Ready, three voices with an unknown voice, dark"
  args={{ scenario: "threeVoices", theme: "dark" }}
/>

<Story
  name="Ready, three voices with an unknown voice, light"
  args={{ scenario: "threeVoices", theme: "light" }}
/>

<Story
  name="Transcript open, dark"
  args={{ scenario: "threeVoices", theme: "dark" }}
  play={openTranscript}
/>

<Story
  name="Sam's promise from the memo, dark"
  args={{ scenario: "externalPromise", theme: "dark" }}
/>

<Story
  name="Sam's promise from the memo, light"
  args={{ scenario: "externalPromise", theme: "light" }}
/>

<Story
  name="Ready, three voices, someone else's memo, dark"
  args={{ scenario: "threeVoicesOther", theme: "dark" }}
/>

<Story
  name="Ready, three voices, someone else's memo, light"
  args={{ scenario: "threeVoicesOther", theme: "light" }}
/>

<Story
  name="Long headline, dark"
  args={{ scenario: "longHeadline", theme: "dark" }}
  play={showsFullHeadline}
/>

<Story name="Long headline, light" args={{ scenario: "longHeadline", theme: "light" }} />

<Story
  name="Phone, long headline, dark"
  args={{ scenario: "longHeadline", theme: "dark", width: "narrow" }}
  globals={PHONE}
/>

<Story
  name="Phone, long headline, transcript open, dark"
  args={{ scenario: "longHeadline", theme: "dark", width: "narrow" }}
  globals={PHONE}
  play={showsFoldedSummary}
/>

<Story
  name="Five voices, three unrecognized, dark"
  args={{ scenario: "fiveVoices", theme: "dark" }}
/>

<Story
  name="Five voices, three unrecognized, light"
  args={{ scenario: "fiveVoices", theme: "light" }}
/>

<Story
  name="Five voices, three unrecognized, someone else's memo, dark"
  args={{ scenario: "fiveVoicesOther", theme: "dark" }}
  play={offersNoNaming}
/>

<Story
  name="Five voices, unrecognized menu open, dark"
  args={{ scenario: "fiveVoices", theme: "dark" }}
  play={showsUnrecognizedMenu}
/>

<Story
  name="Five voices, unrecognized menu open, light"
  args={{ scenario: "fiveVoices", theme: "light" }}
  play={showsUnrecognizedMenu}
/>

<Story
  name="Phone, five voices, three unrecognized, dark"
  args={{ scenario: "fiveVoices", theme: "dark", width: "narrow" }}
  globals={PHONE}
/>

<Story
  name="Phone, five voices, unrecognized drawer open, dark"
  args={{ scenario: "fiveVoices", theme: "dark", width: "narrow" }}
  globals={PHONE}
  play={showsUnrecognizedSheet}
/>

<Story
  name="Phone, five voices, unrecognized drawer open, light"
  args={{ scenario: "fiveVoices", theme: "light", width: "narrow" }}
  globals={PHONE}
  play={showsUnrecognizedSheet}
/>

<Story
  name="Phone, five voices, who's this drawer open, dark"
  args={{ scenario: "fiveVoices", theme: "dark", width: "narrow" }}
  globals={PHONE}
  play={nameVoiceFromSheet}
/>

<Story
  name="Seven voices, the faces stop at four, dark"
  args={{ scenario: "crowd", theme: "dark" }}
  play={capsTheFaces}
/>

<Story
  name="Speed menu open, dark"
  args={{ scenario: "threeVoices", theme: "dark" }}
  play={openSpeedMenu}
/>

<Story
  name="Speed menu open, light"
  args={{ scenario: "threeVoices", theme: "light" }}
  play={openSpeedMenu}
/>

<Story
  name="Phone, speed menu open, dark"
  args={{ scenario: "threeVoices", theme: "dark", width: "narrow" }}
  globals={PHONE}
  play={openSpeedMenu}
/>

<Story
  name="Do it, needs a model, dark"
  args={{ scenario: "threeVoices", doIt: "noModel", theme: "dark" }}
/>

<Story name="Do it, ready, dark" args={{ scenario: "threeVoices", doIt: "ready", theme: "dark" }} />

<Story
  name="Do it, ready, light"
  args={{ scenario: "threeVoices", doIt: "ready", theme: "light" }}
/>

<Story
  name="Do it, starting, dark"
  args={{ scenario: "threeVoices", doIt: "pending", theme: "dark" }}
  play={doItStarting}
/>

<Story
  name="Do it, started, dark"
  args={{ scenario: "threeVoices", doIt: "started", theme: "dark" }}
  play={doItStarted}
/>

<Story
  name="Do it, couldn't start, dark"
  args={{ scenario: "threeVoices", doIt: "failed", theme: "dark" }}
  play={doItFailed}
/>

<Story
  name="Two voices merged into one person show one face, dark"
  args={{ scenario: "mergedVoices", theme: "dark" }}
  play={oneFacePerPerson}
/>

<Story
  name="Two voices merged into one person show one face, light"
  args={{ scenario: "mergedVoices", theme: "light" }}
/>

<Story name="Might be Sam, dark" args={{ scenario: "suggested", theme: "dark" }} />

<Story
  name="Probably Sam, a guessed voice, dark"
  args={{ scenario: "probable", theme: "dark" }}
  play={showsProbableSam}
/>

<Story
  name="Probably Sam, a guessed voice, light"
  args={{ scenario: "probable", theme: "light" }}
  play={showsProbableSam}
/>

<Story
  name="Probably Sam, transcript open, dark"
  args={{ scenario: "probable", theme: "dark" }}
  play={openTranscript}
/>

<Story
  name="Phone, probably Sam, dark"
  args={{ scenario: "probable", theme: "dark", width: "narrow" }}
  globals={PHONE}
/>

<Story
  name="Who's this picker open, dark"
  args={{ scenario: "threeVoices", theme: "dark" }}
  play={openNameVoice}
/>

<Story
  name="Failed, your memo offers Try again, dark"
  args={{ scenario: "failed", theme: "dark" }}
/>

<Story name="Failed, someone else's memo, dark" args={{ scenario: "failedOther", theme: "dark" }} />

<Story
  name="Phone, failed, dark"
  args={{ scenario: "failed", theme: "dark", width: "narrow" }}
  globals={PHONE}
/>

<Story
  name="Phone, pending, dark"
  args={{ scenario: "pending", theme: "dark", width: "narrow" }}
  globals={PHONE}
/>

<Story name="No speech, dark" args={{ scenario: "noSpeech", theme: "dark" }} />

<Story
  name="Long transcript, dark"
  args={{ scenario: "long", theme: "dark" }}
  play={openTranscript}
/>

<Story
  name="Phone, three voices, dark"
  args={{ scenario: "threeVoices", theme: "dark", width: "narrow" }}
  globals={PHONE}
/>

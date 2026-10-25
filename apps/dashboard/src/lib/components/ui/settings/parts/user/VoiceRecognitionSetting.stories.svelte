<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import VoiceRecognitionSettingPlayground, {
    STORY_VOICE_SAMPLES,
  } from "./VoiceRecognitionSettingPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Voice recognition",
    component: VoiceRecognitionSettingPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const STATUS_TIMEOUT = { timeout: 4000 };

  const body = ({ canvasElement }: PlayContext) => within(canvasElement.ownerDocument.body);

  const LEARNED = m.settings_user_preferences_voice_status_learned({ count: STORY_VOICE_SAMPLES });

  const statusLine = ({ canvasElement }: PlayContext) =>
    canvasElement.querySelector<HTMLElement>("[data-voice-status]");

  const showsStatus = (context: PlayContext, text: string) =>
    waitFor(() => {
      const shown = Array.from(statusLine(context)?.children ?? []).find(
        (child) => getComputedStyle(child).opacity === "1",
      );

      expect(shown).toHaveTextContent(text);
    }, STATUS_TIMEOUT);

  const showsLearned = (context: PlayContext) => showsStatus(context, LEARNED);

  const showsNotLearned = (context: PlayContext) =>
    showsStatus(context, m.settings_user_preferences_voice_status_none());

  const showsChecking = async (context: PlayContext) => {
    const line = statusLine(context);

    await expect(line?.querySelector(".shimmer-block")).not.toBeNull();
    await expect(
      within(context.canvasElement).getByText(m.settings_user_preferences_voice_status_checking()),
    ).toBeInTheDocument();
    await expect(line?.getBoundingClientRect().height).toBe(20);
  };

  const showsCouldNotCheck = async (context: PlayContext) => {
    await showsStatus(context, m.settings_user_preferences_voice_status_failed());
    await expect(
      within(context.canvasElement).getByRole("button", {
        name: m.settings_user_preferences_voice_reset(),
      }),
    ).toBeEnabled();
    await expect(
      body(context).queryByText(m.settings_user_preferences_voice_reset_failed()),
    ).toBeNull();
  };

  const openDialog = async (context: PlayContext) => {
    await userEvent.click(
      await within(context.canvasElement).findByRole("button", {
        name: m.settings_user_preferences_voice_reset(),
      }),
    );
    await waitFor(() =>
      expect(
        body(context).getByRole("alertdialog", {
          name: m.settings_user_preferences_voice_reset_title(),
        }),
      ).toBeVisible(),
    );
  };

  const confirmReset = async (context: PlayContext) => {
    await openDialog(context);
    await userEvent.click(
      body(context).getByRole("button", {
        name: m.settings_user_preferences_voice_reset_confirm(),
      }),
    );
  };

  const showsDone = async (context: PlayContext) => {
    await showsLearned(context);
    await confirmReset(context);
    await waitFor(() =>
      expect(context.canvasElement.querySelector("[data-voice-reset-done]")).not.toBeNull(),
    );
    await showsNotLearned(context);
  };

  const revertsOnFailure = async (context: PlayContext) => {
    await confirmReset(context);
    await waitFor(() =>
      expect(
        body(context).getByText(m.settings_user_preferences_voice_reset_failed()),
      ).toBeVisible(),
    );
    await expect(context.canvasElement.querySelector("[data-voice-reset-done]")).toBeNull();
    await showsLearned(context);
  };
</script>

<Story name="Default, dark" args={{ theme: "dark" }} play={showsLearned} />

<Story name="Default, light" args={{ theme: "light" }} play={showsLearned} />

<Story
  name="Not learned yet, dark"
  args={{ theme: "dark", voice: "none" }}
  play={showsNotLearned}
/>

<Story
  name="Not learned yet, light"
  args={{ theme: "light", voice: "none" }}
  play={showsNotLearned}
/>

<Story name="Loading, dark" args={{ theme: "dark", voice: "loading" }} play={showsChecking} />

<Story name="Loading, light" args={{ theme: "light", voice: "loading" }} play={showsChecking} />

<Story
  name="Couldn't check, dark"
  args={{ theme: "dark", voice: "failed" }}
  play={showsCouldNotCheck}
/>

<Story
  name="Couldn't check, light"
  args={{ theme: "light", voice: "failed" }}
  play={showsCouldNotCheck}
/>

<Story name="Dialog open, dark" args={{ theme: "dark" }} play={openDialog} />

<Story name="Dialog open, light" args={{ theme: "light" }} play={openDialog} />

<Story name="Done, dark" args={{ theme: "dark" }} play={showsDone} />

<Story name="Done, light" args={{ theme: "light" }} play={showsDone} />

<Story
  name="Couldn't reset, dark"
  args={{ theme: "dark", outcome: "fails" }}
  play={revertsOnFailure}
/>

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} play={showsLearned} />

<Story
  name="Phone loading, dark"
  args={{ theme: "dark", voice: "loading" }}
  globals={PHONE}
  play={showsChecking}
/>

<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import CircleMuteMenuPlayground from "./CircleMuteMenuPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Mute menu",
    component: CircleMuteMenuPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 5000 };

  const body = () => within(document.body);

  const openBell = async () => {
    await userEvent.click(
      await body().findByRole("button", { name: m.circles_notification_settings() }, SETTLE),
    );
  };

  const openMute = async () => {
    await openBell();
    await userEvent.click(await body().findByText(m.notification_mute_mute(), {}, SETTLE));

    return body().findByRole("textbox", { name: m.notification_mute_input_label() }, SETTLE);
  };

  const typeWhen = async (text: string) => {
    const input = await openMute();

    await userEvent.click(input);
    await userEvent.type(input, text);
  };

  const showsTheInput = async () => {
    const input = await openMute();

    await expect(input).toHaveProperty("value", "");
    await expect(await body().findByText(m.notification_mute_one_hour(), {}, SETTLE)).toBeTruthy();
    await expect(body().getByText(m.notification_mute_indefinite())).toBeTruthy();
  };

  const previewsATypedTime = async () => {
    await typeWhen("tomorrow 9am");

    await expect(await body().findByText(/^Tomorrow, 9:00\sAM$/iu, {}, SETTLE)).toBeTruthy();
    await expect(body().getByText(m.notification_mute_one_hour())).toBeTruthy();
  };

  const refusesAnUnreadableTime = async () => {
    await typeWhen("whenever");

    await expect(await body().findByText(m.common_time_unparsed(), {}, SETTLE)).toBeTruthy();
  };

  const refusesATimePastThirtyDays = async () => {
    await typeWhen("in 45 days");

    await expect(await body().findByText(m.notification_mute_too_far(), {}, SETTLE)).toBeTruthy();
  };

  const enterMutesUntilTheTypedTime = async () => {
    await typeWhen("tomorrow 9am{Enter}");

    await waitFor(
      () =>
        expect(document.querySelector("[data-circle-mute-picked]")?.textContent).toMatch(
          /^Typed: Tomorrow, 9:00\sAM$/iu,
        ),
      SETTLE,
    );
  };

  const showsWhenTheMuteEnds = async () => {
    await openBell();

    await expect(await body().findByText(m.notification_mute_unmute(), {}, SETTLE)).toBeTruthy();
    await expect(
      body().getByText(/^Muted until \w{3}, \w{3} \d{1,2}, \d{1,2}:\d{2}\s[AP]M$/u),
    ).toBeTruthy();
  };
</script>

<Story name="Mute submenu, nothing typed" play={showsTheInput} />

<Story name="Mute submenu, typed time with its preview" play={previewsATypedTime} />

<Story name="Mute submenu, unreadable time" play={refusesAnUnreadableTime} />

<Story name="Mute submenu, past 30 days" play={refusesATimePastThirtyDays} />

<Story name="Enter mutes until the typed time" play={enterMutesUntilTheTypedTime} />

<Story name="Mute submenu, typed time, light" args={{ theme: "light" }} play={previewsATypedTime} />

<Story name="Muted, with the end time" args={{ status: "muted" }} play={showsWhenTheMuteEnds} />

<Story name="Loading" args={{ status: "loading" }} />

<Story name="Phone, mute submenu" globals={PHONE} play={showsTheInput} />

<Story name="Phone, typed time with its preview" globals={PHONE} play={previewsATypedTime} />

<Story name="Phone, past 30 days" globals={PHONE} play={refusesATimePastThirtyDays} />

<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ActivitySurfacePlayground from "./ActivitySurfacePlayground.svelte";
  import { ACTIVITY_SNOOZE_PRESETS } from "./activityReasons";
  import { RATE_LIMITS_ID } from "./activityStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Activity/Snooze menu",
    component: ActivitySurfacePlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 6000 };

  const AT_ITEM = {
    sveltekit_experimental: {
      state: {
        page: { url: new URL(`https://app.reintersect.com/activity?item=${RATE_LIMITS_ID}`) },
      },
    },
  };

  const body = () => within(document.body);

  const FIRST_PRESET = ACTIVITY_SNOOZE_PRESETS[0]?.label() ?? "";

  const openSnooze = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() => {
      const visible = within(canvasElement)
        .getAllByRole("button", { name: m.activity_snooze_conversation() })
        .find((button) => button.getClientRects().length > 0);

      expect(visible).toBeDefined();

      return visible as HTMLElement;
    }, SETTLE);

    await userEvent.click(trigger);

    return body().findByRole("textbox", { name: m.activity_snooze_input_label() }, SETTLE);
  };

  const showsPresets = async (context: PlayContext) => {
    await openSnooze(context);

    await expect(await body().findByRole("menuitem", { name: FIRST_PRESET }, SETTLE)).toBeTruthy();
  };

  const typesATime = async (context: PlayContext) => {
    const input = await openSnooze(context);

    await userEvent.type(input, "tomorrow 9am");

    await expect(
      await body().findByRole("menuitem", { name: /^Tomorrow, 9:00\sAM$/iu }, SETTLE),
    ).toBeTruthy();
    await expect(
      body().getByRole("menuitem", { name: m.activity_snooze_next_week() }),
    ).toBeTruthy();
  };

  const saysWhenItCantRead = async (context: PlayContext) => {
    const input = await openSnooze(context);

    await userEvent.type(input, "whenever");

    await expect(await body().findByText(m.common_time_unparsed(), {}, SETTLE)).toBeTruthy();
  };

  const saysWhenTooFar = async (context: PlayContext) => {
    const input = await openSnooze(context);

    await userEvent.type(input, "in 45 days");

    await expect(await body().findByText(m.activity_snooze_too_far(), {}, SETTLE)).toBeTruthy();
  };

  const showsATooltip = async ({ canvasElement }: PlayContext) => {
    const trigger = await waitFor(() => {
      const visible = within(canvasElement)
        .getAllByRole("button", { name: m.activity_snooze_conversation() })
        .find((button) => button.getClientRects().length > 0);

      expect(visible).toBeDefined();

      return visible as HTMLElement;
    }, SETTLE);

    await userEvent.hover(trigger);

    await waitFor(
      () =>
        expect(
          trigger.ownerDocument.querySelector("[data-tooltip-content]")?.textContent,
        ).toContain(m.activity_snooze_conversation()),
      SETTLE,
    );

    await userEvent.click(trigger);
    await body().findByRole("textbox", { name: m.activity_snooze_input_label() }, SETTLE);

    await waitFor(() => expect(body().queryByRole("tooltip")).toBeNull(), SETTLE);
  };

  const phoneSheetPresets = async (context: PlayContext) => {
    await openSnooze(context);

    await expect(await body().findByRole("button", { name: FIRST_PRESET }, SETTLE)).toBeTruthy();
    await expect(body().getByRole("dialog")).toBeTruthy();
  };

  const phoneSheetTypesATime = async (context: PlayContext) => {
    const input = await openSnooze(context);

    await userEvent.click(input);
    await userEvent.type(input, "tomorrow 9am");

    await expect(
      await body().findByRole("button", { name: /^Tomorrow, 9:00\sAM$/iu }, SETTLE),
    ).toBeTruthy();
    await expect(body().getByRole("dialog")).toBeTruthy();
  };

  const enterSnoozesUntilTheTypedTime = async (context: PlayContext) => {
    const input = await openSnooze(context);

    await userEvent.type(input, "in 2h{Enter}");

    await waitFor(
      () =>
        expect(
          context.canvasElement.querySelector(`[data-activity-row="${RATE_LIMITS_ID}"]`),
        ).toBeNull(),
      SETTLE,
    );
  };
</script>

<Story name="Presets only" args={{ theme: "dark" }} parameters={AT_ITEM} play={showsPresets} />

<Story
  name="A typed time and its preview"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  play={typesATime}
/>

<Story
  name="A typed time, light"
  args={{ theme: "light" }}
  parameters={AT_ITEM}
  play={typesATime}
/>

<Story
  name="Couldn't read that time"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  play={saysWhenItCantRead}
/>

<Story
  name="Past the 30 day window"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  play={saysWhenTooFar}
/>

<Story
  name="Enter snoozes until the typed time"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  play={enterSnoozesUntilTheTypedTime}
/>

<Story
  name="Tooltip on the snooze button"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  play={showsATooltip}
/>

<Story
  name="Phone, presets"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  globals={PHONE}
  play={phoneSheetPresets}
/>

<Story
  name="Phone, a typed time in the sheet"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  globals={PHONE}
  play={phoneSheetTypesATime}
/>

<Story
  name="Phone, Enter snoozes until the typed time"
  args={{ theme: "dark" }}
  parameters={AT_ITEM}
  globals={PHONE}
  play={enterSnoozesUntilTheTypedTime}
/>

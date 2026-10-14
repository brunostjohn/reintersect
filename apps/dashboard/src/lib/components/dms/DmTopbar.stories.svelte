<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import DmTopbarPlayground from "./DmTopbarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Top bar",
    component: DmTopbarPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  function found<T>(value: T | null | undefined, what: string) {
    if (value === null || value === undefined) throw new Error(`No ${what} yet`);

    return value;
  }

  const menuItems = () =>
    Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).map((item) =>
      item.textContent?.replace(/\s+/gu, " ").trim(),
    );

  const body = () => within(document.body);

  const openMenu = async (canvasElement: HTMLElement) => {
    const trigger = await waitFor(
      () =>
        found(canvasElement.querySelector<HTMLElement>("[data-dm-topbar-menu]"), "menu trigger"),
      SETTLE,
    );

    await userEvent.click(trigger);
  };

  const openMute = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement);
    await userEvent.click(await body().findByText(m.notification_mute_mute(), {}, SETTLE));

    return body().findByRole("textbox", { name: m.notification_mute_input_label() }, SETTLE);
  };

  const showsTheMuteChoices = async (context: PlayContext) => {
    const input = await openMute(context);

    await expect(input).toHaveProperty("value", "");
    await expect(await body().findByText(m.notification_mute_one_hour(), {}, SETTLE)).toBeTruthy();
    await expect(body().getByText(m.notification_mute_one_week())).toBeTruthy();
    await expect(body().getByText(m.notification_mute_indefinite())).toBeTruthy();
  };

  const presetMutes = async (context: PlayContext) => {
    await openMute(context);
    await userEvent.click(await body().findByText(m.notification_mute_eight_hours(), {}, SETTLE));

    await waitFor(
      () =>
        expect(document.querySelector("[data-dm-mute-picked]")?.textContent).toBe(
          "Preset: eight_hours",
        ),
      SETTLE,
    );
  };

  const enterMutesUntilTheTypedTime = async (context: PlayContext) => {
    const input = await openMute(context);

    await userEvent.click(input);
    await userEvent.type(input, "tomorrow 9am{Enter}");

    await waitFor(
      () =>
        expect(document.querySelector("[data-dm-mute-picked]")?.textContent).toMatch(
          /^Typed: Tomorrow, 9:00\sAM$/iu,
        ),
      SETTLE,
    );
  };

  const refusesATimePastThirtyDays = async (context: PlayContext) => {
    const input = await openMute(context);

    await userEvent.click(input);
    await userEvent.type(input, "in 45 days");

    await expect(await body().findByText(m.notification_mute_too_far(), {}, SETTLE)).toBeTruthy();
  };

  const showsAnIndefiniteMute = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement);

    await waitFor(
      () =>
        expect(menuItems()).toEqual([
          "Add to favorites",
          "Copy link",
          "Mark as read",
          expect.stringMatching(/^Unmute ?Muted until you turn it back on$/u),
        ]),
      SETTLE,
    );
  };

  const showsWhenTheMuteEnds = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement);

    await expect(await body().findByText(m.notification_mute_unmute(), {}, SETTLE)).toBeTruthy();
    await expect(
      body().getByText(/^Muted until \w{3}, \w{3} \d{1,2}, \d{1,2}:\d{2}\s[AP]M$/u),
    ).toBeTruthy();
  };

  const unmutes = async ({ canvasElement }: PlayContext) => {
    await openMenu(canvasElement);
    await userEvent.click(await body().findByText(m.notification_mute_unmute(), {}, SETTLE));

    await waitFor(
      () => expect(document.querySelector("[data-dm-mute-picked]")?.textContent).toBe("Unmuted"),
      SETTLE,
    );
  };

  const opensMenuWith =
    (expected: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      const trigger = await waitFor(
        () =>
          found(canvasElement.querySelector<HTMLElement>("[data-dm-topbar-menu]"), "menu trigger"),
        SETTLE,
      );

      await userEvent.click(trigger);
      await waitFor(() => expect(menuItems()).toEqual(expected), SETTLE);
    };

  const togglesThePanel = async ({ canvasElement }: PlayContext) => {
    const toggle = await waitFor(
      () => found(canvasElement.querySelector<HTMLElement>("[data-dm-context-toggle]"), "toggle"),
      SETTLE,
    );

    await waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("false"), SETTLE);
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-pressed")).toBe("true"), SETTLE);
  };

  const showsNoPanelControls = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector("[data-dm-topbar-menu]")).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelector("[data-dm-context-toggle]")).toBeNull();
    expect(canvasElement.querySelector("[data-status-chip]")).toBeNull();
  };

  const showsNoMenuWhileLoading = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelector("[data-dm-topbar]")).not.toBeNull(),
      SETTLE,
    );
    expect(canvasElement.querySelector("[data-dm-topbar-menu]")).toBeNull();
  };

  const showsTheStatus = async ({ canvasElement }: PlayContext) => {
    const status = await waitFor(
      () => found(canvasElement.querySelector<HTMLElement>("[data-custom-status]"), "status"),
      SETTLE,
    );

    expect(status.textContent).toContain("Back Monday");
    expect(canvasElement.textContent).not.toContain("Head of Operations");
  };

  const showsNoMenuOnError = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.textContent).toContain("Couldn't load this person"),
      SETTLE,
    );
    expect(canvasElement.querySelector("[data-dm-topbar-menu]")).toBeNull();
  };
</script>

<Story name="Loading" args={{ person: "loading", theme: "dark" }} play={showsNoMenuWhileLoading} />

<Story name="Loading, light" args={{ person: "loading", theme: "light" }} />

<Story name="Error" args={{ person: "error", theme: "dark" }} play={showsNoMenuOnError} />

<Story name="Error, phone" args={{ person: "error", theme: "dark" }} globals={PHONE} />

<Story
  name="No messages yet"
  args={{ conversation: "none", waitingOn: "nobody", theme: "dark" }}
  play={opensMenuWith(["Add to favorites", "Copy link", "Mark as unread", "Mute"])}
/>

<Story
  name="No messages yet, light"
  args={{ conversation: "none", waitingOn: "nobody", theme: "light" }}
/>

<Story
  name="Populated, dark"
  args={{ subtitle: "Head of Operations", theme: "dark" }}
  play={togglesThePanel}
/>

<Story
  name="Populated, light"
  args={{ subtitle: "Head of Operations", panel: "open", theme: "light" }}
/>

<Story
  name="Menu open"
  args={{ subtitle: "Head of Operations", theme: "dark" }}
  play={opensMenuWith(["Add to favorites", "Copy link", "Mark as unread", "Mute"])}
/>

<Story
  name="Unread and muted"
  args={{ conversation: "muted", theme: "dark" }}
  play={showsAnIndefiniteMute}
/>

<Story
  name="Muted for a while, with the end time"
  args={{ conversation: "mutedUntil", theme: "dark" }}
  play={showsWhenTheMuteEnds}
/>

<Story name="Unmute" args={{ conversation: "mutedUntil", theme: "dark" }} play={unmutes} />

<Story name="Mute submenu" args={{ theme: "dark" }} play={showsTheMuteChoices} />

<Story name="Mute submenu, light" args={{ theme: "light" }} play={showsTheMuteChoices} />

<Story name="Mute for 8 hours" args={{ theme: "dark" }} play={presetMutes} />

<Story
  name="Enter mutes until the typed time"
  args={{ theme: "dark" }}
  play={enterMutesUntilTheTypedTime}
/>

<Story
  name="Mute submenu, past 30 days"
  args={{ theme: "dark" }}
  play={refusesATimePastThirtyDays}
/>

<Story
  name="Phone, mute submenu"
  args={{ waitingOn: "partner", theme: "dark" }}
  globals={PHONE}
  play={showsTheMuteChoices}
/>

<Story
  name="Phone, typed time"
  args={{ waitingOn: "partner", theme: "dark" }}
  globals={PHONE}
  play={enterMutesUntilTheTypedTime}
/>

<Story
  name="Phone, muted with the end time"
  args={{ conversation: "mutedUntil", waitingOn: "partner", theme: "dark" }}
  globals={PHONE}
  play={showsWhenTheMuteEnds}
/>

<Story name="Circle chat off" args={{ panel: "off", theme: "dark" }} play={showsNoPanelControls} />

<Story
  name="Phone"
  args={{ subtitle: "Head of Operations", waitingOn: "partner", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="With a status, dark"
  args={{ subtitle: "Head of Operations", status: "custom", theme: "dark" }}
  play={showsTheStatus}
/>

<Story
  name="With a status, light"
  args={{ subtitle: "Head of Operations", status: "custom", theme: "light" }}
/>

<Story
  name="With an emoji-only status"
  args={{ subtitle: "Head of Operations", status: "emojiOnly", theme: "dark" }}
/>

<Story
  name="In a call"
  args={{ subtitle: "Head of Operations", status: "inCall", theme: "dark" }}
/>

<Story
  name="With a status, phone"
  args={{ subtitle: "Head of Operations", status: "custom", waitingOn: "partner", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Phone, light, panel open"
  args={{ waitingOn: "partner", panel: "open", theme: "light" }}
  globals={PHONE}
/>

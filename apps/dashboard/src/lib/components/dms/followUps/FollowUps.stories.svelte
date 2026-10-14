<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import DmChatPlayground from "$lib/components/dms/DmChatPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Follow-ups",
    component: DmChatPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const messageOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-chat-message="${id}"]`);

  const menuText = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'))
      .map((item) => item.textContent ?? "")
      .join("|");

  const openMenuOn = async (canvasElement: HTMLElement, id: string) => {
    const message = await waitFor(() => {
      const row = messageOf(canvasElement, id);
      if (row === null) throw new Error("No message yet");

      return row;
    }, SETTLE);
    const { left, top } = message.getBoundingClientRect();

    await fireEvent.contextMenu(message, { clientX: left + 80, clientY: top + 12 });
  };

  const showsBothMarkers = async ({ canvasElement }: PlayContext) => {
    await waitFor(
      () => expect(canvasElement.querySelectorAll("[data-chat-follow-up]")).toHaveLength(2),
      SETTLE,
    );
    expect(
      messageOf(canvasElement, "dm-x-caterer")?.querySelector("[data-chat-follow-up]")?.textContent,
    ).toContain("Reminder if no reply by");
  };

  const offersNoReplyOnYourOwn = async ({ canvasElement }: PlayContext) => {
    await openMenuOn(canvasElement, "dm-x-budget");
    await waitFor(() => expect(menuText()).toContain("Remind me if no reply"), SETTLE);
  };

  const offersRemindMeOnTheirs = async ({ canvasElement }: PlayContext) => {
    await openMenuOn(canvasElement, "dm-x-drive");
    await waitFor(() => expect(menuText()).toContain("Remind me about this"), SETTLE);
  };

  const offersCancelOnASetReminder = async ({ canvasElement }: PlayContext) => {
    await openMenuOn(canvasElement, "dm-x-caterer");
    await waitFor(() => expect(menuText()).toContain("Cancel reminder"), SETTLE);
  };

  const body = () => within(document.body);

  const openRemindMe = async (canvasElement: HTMLElement) => {
    await openMenuOn(canvasElement, "dm-x-drive");
    await userEvent.click(await body().findByText("Remind me about this", {}, SETTLE));

    return body().findByRole("textbox", { name: "Remind me at" }, SETTLE);
  };

  const remindMeShowsPresets = async ({ canvasElement }: PlayContext) => {
    await openRemindMe(canvasElement);

    await expect(await body().findByText("Later today", {}, SETTLE)).toBeTruthy();
  };

  const remindMeReadsATypedTime = async ({ canvasElement }: PlayContext) => {
    const input = await openRemindMe(canvasElement);

    await userEvent.type(input, "tomorrow 9am");

    await expect(await body().findByText(/^Tomorrow, 9:00\sAM$/iu, {}, SETTLE)).toBeTruthy();
    await expect(body().getByText("Next week")).toBeTruthy();
  };

  const remindMeSaysWhenItCantRead = async ({ canvasElement }: PlayContext) => {
    const input = await openRemindMe(canvasElement);

    await userEvent.type(input, "whenever");

    await expect(await body().findByText("Couldn't read that time", {}, SETTLE)).toBeTruthy();
  };

  const remindMeSetsTheTypedTime = async ({ canvasElement }: PlayContext) => {
    const input = await openRemindMe(canvasElement);

    await userEvent.type(input, "in 2h{Enter}");

    await waitFor(
      () => expect(body().queryByRole("textbox", { name: "Remind me at" })).toBeNull(),
      SETTLE,
    );
  };
</script>

<Story
  name="Markers on a set reminder, dark"
  args={{ extras: "followUps", theme: "dark" }}
  play={showsBothMarkers}
/>

<Story name="Markers on a set reminder, light" args={{ extras: "followUps", theme: "light" }} />

<Story
  name="Menu on your own message"
  args={{ extras: "followUps", theme: "dark" }}
  play={offersNoReplyOnYourOwn}
/>

<Story
  name="Menu on a received message"
  args={{ extras: "followUps", theme: "dark" }}
  play={offersRemindMeOnTheirs}
/>

<Story
  name="Menu on a message with a reminder"
  args={{ extras: "followUps", theme: "dark" }}
  play={offersCancelOnASetReminder}
/>

<Story name="Phone" args={{ extras: "followUps", theme: "dark" }} globals={PHONE} />

<Story
  name="Remind me, presets only"
  args={{ extras: "followUps", theme: "dark" }}
  play={remindMeShowsPresets}
/>

<Story
  name="Remind me, a typed time and its preview"
  args={{ extras: "followUps", theme: "dark" }}
  play={remindMeReadsATypedTime}
/>

<Story
  name="Remind me, a typed time, light"
  args={{ extras: "followUps", theme: "light" }}
  play={remindMeReadsATypedTime}
/>

<Story
  name="Remind me, couldn't read that time"
  args={{ extras: "followUps", theme: "dark" }}
  play={remindMeSaysWhenItCantRead}
/>

<Story
  name="Remind me, Enter sets the typed time"
  args={{ extras: "followUps", theme: "dark" }}
  play={remindMeSetsTheTypedTime}
/>

<Story
  name="Remind me on a phone"
  args={{ extras: "followUps", theme: "dark" }}
  globals={PHONE}
  play={remindMeReadsATypedTime}
/>

<Story name="Loading" args={{ extras: "followUps", extrasLoad: "loading", theme: "dark" }} />

<Story name="Error" args={{ extras: "followUps", extrasLoad: "error", theme: "dark" }} />

<Story name="Empty, no reminders" args={{ extras: "promises", theme: "dark" }} />

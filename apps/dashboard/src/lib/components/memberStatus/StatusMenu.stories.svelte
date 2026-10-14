<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StatusMenuPlayground from "./StatusMenuPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Account status menu",
    component: StatusMenuPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 5000 };

  const body = () => within(document.body);

  const findItem = (name: RegExp) =>
    waitFor(() => {
      const [item] = [
        ...body().queryAllByRole("menuitem", { name }),
        ...body().queryAllByRole("button", { name }),
      ];

      expect(item).toBeDefined();

      return item as HTMLElement;
    }, SETTLE);

  const openAvailability = async () => {
    await userEvent.click(await findItem(/^Availability:/));
  };

  const showsAvailability = async () => {
    await openAvailability();

    for (const name of [/^Online/, /^Idle/, /^Do not disturb/, /^Appear offline/]) {
      await expect(await findItem(name)).toBeTruthy();
    }
  };

  const showsDurations = async () => {
    await openAvailability();
    await userEvent.click(await findItem(/^Do not disturb/));

    await waitFor(
      () => expect(document.body.querySelectorAll("[data-status-duration]")).toHaveLength(6),
      SETTLE,
    );
  };

  const showsSuggestions = async () => {
    await expect(await body().findByText("In a meeting", {}, SETTLE)).toBeTruthy();
    await expect(body().getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  };

  const openDurations = async () => {
    await openAvailability();
    await userEvent.click(await findItem(/^Do not disturb/));

    return body().findByRole("textbox", { name: "Until when" }, SETTLE);
  };

  const readsATypedEnd = async () => {
    const input = await openDurations();

    await userEvent.type(input, "in 2 hours");

    await waitFor(
      () => expect(document.body.querySelector("[data-status-until]")).not.toBeNull(),
      SETTLE,
    );
    await expect(document.body.querySelectorAll("[data-status-duration]")).toHaveLength(6);
  };

  const refusesAnEndPastAYear = async () => {
    const input = await openDurations();

    await userEvent.type(input, "in 60 weeks");

    await expect(await body().findByText("Pick a time in the next year", {}, SETTLE)).toBeTruthy();
  };

  const savesATypedClearTime = async () => {
    await userEvent.type(await body().findByRole("textbox", { name: "Status" }, SETTLE), "Focus");
    await userEvent.click(body().getByLabelText("Clear after"));

    const input = await body().findByRole("textbox", { name: "Until when" }, SETTLE);

    await userEvent.type(input, "in 3 hours{Enter}");

    await waitFor(
      () => expect(body().getByLabelText("Clear after").textContent).toMatch(/Until /u),
      SETTLE,
    );
  };

  const fillsFromSuggestion = async () => {
    await userEvent.click(await body().findByRole("button", { name: /Commuting/ }, SETTLE));

    await expect(body().getByRole("textbox", { name: "Status" })).toHaveProperty(
      "value",
      "Commuting",
    );
    await expect(body().getByText("9/100")).toBeTruthy();
  };
</script>

<Story name="No status, dark" args={{ theme: "dark" }} />

<Story name="No status, light" args={{ theme: "light" }} />

<Story
  name="Status and Do not disturb, dark"
  args={{ custom: "set", presence: "dnd", theme: "dark" }}
/>

<Story
  name="Status and Do not disturb, light"
  args={{ custom: "set", presence: "dnd", theme: "light" }}
/>

<Story
  name="Emoji-only status while idle"
  args={{ custom: "emojiOnly", presence: "idle", theme: "dark" }}
/>

<Story
  name="Long custom-emoji status, appearing offline"
  args={{ custom: "long", presence: "invisible", presenceForever: true, theme: "light" }}
/>

<Story name="In a call" args={{ custom: "set", inCall: true, theme: "dark" }} />

<Story
  name="Availability submenu"
  args={{ presence: "dnd", theme: "dark" }}
  play={showsAvailability}
/>

<Story name="Duration submenu" args={{ theme: "dark" }} play={showsDurations} />

<Story name="Menu on a phone" args={{ custom: "set", theme: "dark" }} globals={PHONE} />

<Story
  name="Durations on a phone"
  args={{ theme: "light" }}
  globals={PHONE}
  play={showsDurations}
/>

<Story name="Duration submenu with a typed end" args={{ theme: "dark" }} play={readsATypedEnd} />

<Story
  name="Duration submenu with a typed end, light"
  args={{ theme: "light" }}
  play={readsATypedEnd}
/>

<Story
  name="Duration submenu, an end past a year"
  args={{ theme: "dark" }}
  play={refusesAnEndPastAYear}
/>

<Story
  name="Durations on a phone with a typed end"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={readsATypedEnd}
/>

<Story
  name="Closed footer while in a call"
  args={{ custom: "set", inCall: true, surface: "closed", theme: "dark" }}
/>

<Story
  name="Editor, new status, dark"
  args={{ surface: "dialog", theme: "dark" }}
  play={showsSuggestions}
/>

<Story name="Editor, new status, light" args={{ surface: "dialog", theme: "light" }} />

<Story
  name="Editor filled from a suggestion"
  args={{ surface: "dialog", theme: "dark" }}
  play={fillsFromSuggestion}
/>

<Story name="Editor, editing a status" args={{ custom: "set", surface: "dialog", theme: "dark" }} />

<Story
  name="Editor with a long custom-emoji status"
  args={{ custom: "long", surface: "dialog", theme: "light" }}
/>

<Story
  name="Editor with a typed clear time"
  args={{ surface: "dialog", theme: "dark" }}
  play={savesATypedClearTime}
/>

<Story
  name="Editor on a phone"
  args={{ custom: "set", surface: "dialog", theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Editor on a phone with a typed clear time"
  args={{ surface: "dialog", theme: "dark" }}
  globals={PHONE}
  play={savesATypedClearTime}
/>

<Story
  name="Availability on a phone"
  args={{ presence: "dnd", theme: "dark" }}
  globals={PHONE}
  play={showsAvailability}
/>

<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import WhenFieldPlayground from "./WhenFieldPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Time/When field",
    component: WhenFieldPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const SETTLE = { timeout: 5000 };

  const body = () => within(document.body);

  const typingKeepsTheMenuOpen = async () => {
    const input = await body().findByRole("textbox", { name: "Snooze until" }, SETTLE);

    await userEvent.click(input);
    await userEvent.type(input, "fri 5pm");

    await waitFor(() => expect(document.activeElement).toBe(input), SETTLE);
    await expect(await body().findByRole("menuitem", { name: /^Fri, 5:00\sPM$/iu })).toBeTruthy();
    await expect(body().getByRole("menuitem", { name: "Tomorrow morning" })).toBeTruthy();
  };

  const enterPicksTheTypedTime = async () => {
    const input = await body().findByRole("textbox", { name: "Snooze until" }, SETTLE);

    await userEvent.click(input);
    await userEvent.type(input, "in 2h{Enter}");

    await expect(await body().findByText(/^Typed: Today, 4:17\sPM$/iu, {}, SETTLE)).toBeTruthy();
  };
</script>

<Story name="Presets only" args={{ site: "snooze" }} />

<Story name="Typed time with its preview" args={{ site: "snooze", initialText: "tomorrow 9am" }} />

<Story name="Couldn't read that time" args={{ site: "snooze", initialText: "whenever" }} />

<Story name="A time in the past" args={{ site: "snooze", initialText: "in 0" }} />

<Story name="Past the snooze window" args={{ site: "snooze", initialText: "in 45 days" }} />

<Story
  name="Reminder presets with a typed weekday"
  args={{ site: "remind", initialText: "next friday 3pm" }}
/>

<Story name="Status durations with a typed end" args={{ site: "status", initialText: "until 5" }} />

<Story name="Light, typed time" args={{ site: "snooze", initialText: "in 2h", theme: "light" }} />

<Story name="Phone, typed time" args={{ site: "snooze", initialText: "in 2h" }} globals={PHONE} />

<Story name="Phone, presets only" args={{ site: "status" }} globals={PHONE} />

<Story name="Typing keeps the menu open" args={{ site: "snooze" }} play={typingKeepsTheMenuOpen} />

<Story name="Enter picks the typed time" args={{ site: "snooze" }} play={enterPicksTheTypedTime} />

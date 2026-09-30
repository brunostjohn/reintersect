<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import MoveCallDialogPlayground from "./MoveCallDialogPlayground.svelte";

  const QUARTER_HOUR = 15 * 60_000;
  const HOUR = 4 * QUARTER_HOUR;
  const storyNow = Date.now();
  const tomorrow = Math.ceil((storyNow + 26 * HOUR) / QUARTER_HOUR) * QUARTER_HOUR;

  const body = () => within(document.body);

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Move call dialog",
    component: MoveCallDialogPlayground,
    args: { scheduledFor: tomorrow, durationMinutes: 30 },
  });
</script>

<Story name="Tomorrow's call" />

<Story name="Longer call" args={{ durationMinutes: 90 }} />

<Story name="No length set yet" args={{ durationMinutes: null }} />

<Story
  name="Past time error"
  args={{ scheduledFor: storyNow + 60_000 }}
  play={async () => {
    await userEvent.click(body().getByLabelText("Time"));
    await userEvent.click(await body().findByRole("option", { name: /^12:00\s?AM$/u }));
    await userEvent.click(body().getByRole("button", { name: "Move" }));
  }}
/>

<Story name="Phone" globals={{ viewport: { value: "mobile1", isRotated: false } }} />

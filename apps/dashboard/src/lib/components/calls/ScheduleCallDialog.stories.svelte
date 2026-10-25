<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import {
    NORTHWIND,
    NORTHWIND_OVERDUE,
  } from "$lib/components/calls/relationships/relationshipFixtures";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import ScheduleCallDialogPlayground from "./ScheduleCallDialogPlayground.svelte";

  const body = () => within(document.body);

  const knows = (relationship: typeof NORTHWIND) => () =>
    Promise.resolve({ relationships: [relationship] });

  const invite = (email: string) => async () => {
    await userEvent.type(body().getByLabelText("Invite by email"), `${email},`);
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Schedule call dialog",
    component: ScheduleCallDialogPlayground,
  });
</script>

<Story name="Empty" asChild>
  <AvatarDataStoryProvider><ScheduleCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="From the circle header" asChild>
  <AvatarDataStoryProvider><ScheduleCallDialogPlayground fromCircle /></AvatarDataStoryProvider>
</Story>

<Story name="Direct message" asChild>
  <AvatarDataStoryProvider><ScheduleCallDialogPlayground direct /></AvatarDataStoryProvider>
</Story>

<Story
  name="Direct message, scheduling"
  asChild
  play={async () => {
    await userEvent.click(body().getByTestId("scheduleCallSubmit"));
  }}
>
  <AvatarDataStoryProvider>
    <ScheduleCallDialogPlayground direct submitting />
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Filled"
  asChild
  play={async () => {
    await userEvent.type(body().getByLabelText("Invite by email"), "guest@example.com,");
    await userEvent.type(body().getByLabelText("Add a note (optional)"), "Walk through the rollout.");
  }}
>
  <AvatarDataStoryProvider><ScheduleCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="With a title"
  asChild
  play={async () => {
    await userEvent.type(await body().findByLabelText("Meeting name"), "Rollout go/no-go");
  }}
>
  <AvatarDataStoryProvider><ScheduleCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="Past time error"
  asChild
  play={async () => {
    await userEvent.click(body().getByLabelText("Time"));
    await userEvent.click(await body().findByRole("option", { name: /^12:00\s?AM$/u }));
    await userEvent.click(body().getByRole("button", { name: "Schedule" }));
  }}
>
  <AvatarDataStoryProvider><ScheduleCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="Submitting"
  asChild
  play={async () => {
    await userEvent.click(body().getByRole("button", { name: "Schedule" }));
  }}
>
  <AvatarDataStoryProvider><ScheduleCallDialogPlayground submitting /></AvatarDataStoryProvider>
</Story>

<Story name="Known guest" asChild play={invite("alex@northwind.example")}>
  <AvatarDataStoryProvider>
    <ScheduleCallDialogPlayground relationships={knows(NORTHWIND)} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Known guest, overdue" asChild play={invite("alex@northwind.example")}>
  <AvatarDataStoryProvider>
    <ScheduleCallDialogPlayground relationships={knows(NORTHWIND_OVERDUE)} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Unknown guest" asChild play={invite("priya@elsewhere.example")}>
  <AvatarDataStoryProvider>
    <ScheduleCallDialogPlayground relationships={knows(NORTHWIND)} />
  </AvatarDataStoryProvider>
</Story>

<script module lang="ts">
  import ViewerStoryFrame from "@reintersect/connect-svelte/components/ViewerStoryFrame";
  import {
    ACTIVE_CIRCLE,
    DISCONNECTED_CIRCLE,
    STORY_HREF,
  } from "@reintersect/connect-svelte/fixtures";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import ConversionStart from "./ConversionStart.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const noop = () => {};
  const onStart = fn();

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Viewer/Conversion start",
    component: ConversionStart,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Idle"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onStart.mockClear();
    await expect(
      canvas.getByRole("heading", {
        name: "Bring Acme's conversations into your own Reintersect",
      }),
    ).toBeVisible();
    await userEvent.click(canvas.getByTestId("connect-conversion-google"));
    await expect(onStart).toHaveBeenLastCalledWith("google");
    await userEvent.click(canvas.getByTestId("connect-conversion-email"));
    await expect(onStart).toHaveBeenLastCalledWith("email");
    await userEvent.click(canvas.getByTestId("connect-conversion-sign-in"));
    await expect(onStart).toHaveBeenLastCalledWith("existing");
    await expect(onStart).toHaveBeenCalledTimes(3);
  }}
>
  <ViewerStoryFrame>
    <ConversionStart
      circle={ACTIVE_CIRCLE}
      failed={false}
      pending={false}
      failure={undefined}
      backHref={STORY_HREF}
      onRetry={noop}
      {onStart}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Pending"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-conversion-google")).toBeDisabled();
    await expect(canvas.getByTestId("connect-conversion-email")).toBeDisabled();
  }}
>
  <ViewerStoryFrame>
    <ConversionStart
      circle={ACTIVE_CIRCLE}
      failed={false}
      pending
      failure={undefined}
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Ended"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-conversion-ended")).toBeVisible();
    await expect(canvas.queryByTestId("connect-conversion-google")).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ConversionStart
      circle={ACTIVE_CIRCLE}
      failed={false}
      pending={false}
      failure="ended"
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Disconnected circle">
  <ViewerStoryFrame>
    <ConversionStart
      circle={DISCONNECTED_CIRCLE}
      failed={false}
      pending={false}
      failure={undefined}
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Rate limited"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toBeVisible();
    await expect(canvas.getByTestId("connect-conversion-google")).toBeEnabled();
  }}
>
  <ViewerStoryFrame>
    <ConversionStart
      circle={ACTIVE_CIRCLE}
      failed={false}
      pending={false}
      failure="rate_limited"
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Start fails">
  <ViewerStoryFrame>
    <ConversionStart
      circle={ACTIVE_CIRCLE}
      failed={false}
      pending={false}
      failure="failed"
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Loading">
  <ViewerStoryFrame>
    <ConversionStart
      circle={undefined}
      failed={false}
      pending={false}
      failure={undefined}
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Error"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "Try again" })).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ConversionStart
      circle={undefined}
      failed
      pending={false}
      failure={undefined}
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Phone width" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ConversionStart
      circle={ACTIVE_CIRCLE}
      failed={false}
      pending={false}
      failure={undefined}
      backHref={STORY_HREF}
      onRetry={noop}
      onStart={noop}
    />
  </ViewerStoryFrame>
</Story>

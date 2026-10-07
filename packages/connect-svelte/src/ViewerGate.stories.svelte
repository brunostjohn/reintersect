<script module lang="ts">
  import type { ViewGate } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import ViewerGate from "./ViewerGate.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { STORY_HREF } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
  const LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#18181b"/><path d="M18 46 32 18l14 28z" fill="#a78bfa"/></svg>',
  )}`;
  const SLACK_GATE: ViewGate = {
    hostWorkspaceName: "Acme",
    hostWorkspaceLogoUrl: LOGO,
    provider: "slack",
    state: "open",
  };
  const DISCORD_GATE: ViewGate = { ...SLACK_GATE, provider: "discord" };
  const ENDED_GATE: ViewGate = { ...SLACK_GATE, state: "ended" };
  const ROTATED_GATE: ViewGate = { ...SLACK_GATE, state: "rotated" };
  const NO_LOGO_GATE: ViewGate = {
    ...SLACK_GATE,
    hostWorkspaceName: "Northwind Traders International Holdings",
    hostWorkspaceLogoUrl: null,
  };
  const onRetry = fn();

  const { Story } = defineMeta({
    title: "Connect/Viewer/Gate",
    component: ViewerGate,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Sign in with Slack"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const gate = canvas.getByTestId("connect-viewer-gate");
    await expect(gate).toHaveAttribute("data-gate-state", "signIn");
    await expect(
      canvas.getByRole("heading", { name: "Sign in to read what Acme shared" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Sign in with Slack" })).toHaveAttribute(
      "href",
      STORY_HREF,
    );
    await expect(canvas.getByRole("link", { name: "Open in Reintersect" })).toBeVisible();
    await expect(canvas.getByText(/On Acme\?/u)).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={SLACK_GATE}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Sign in with Discord"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Sign in with Discord" })).toBeVisible();
    await expect(
      canvas.getByText(/Only people who can see the Discord channel can open it/u),
    ).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={DISCORD_GATE}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Not in the channel"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-gate")).toHaveAttribute(
      "data-gate-state",
      "notMember",
    );
    await expect(
      canvas.getByRole("heading", { name: "Aaron Boodman isn't in this channel" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Use another account" })).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={SLACK_GATE}
      outcome={{ kind: "notMember", displayName: "Aaron Boodman" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Not in the channel, unnamed">
  <ViewerStoryFrame>
    <ViewerGate
      gate={DISCORD_GATE}
      outcome={{ kind: "notMember", displayName: null }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Member list pending"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Still checking who's in the channel" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Try again" })).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={SLACK_GATE}
      outcome={{ kind: "pending" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Sign-in failed"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Couldn't sign you in" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Sign in with Slack" })).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={SLACK_GATE}
      outcome={{ kind: "failed" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Connection ended"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-gate-ended")).toHaveTextContent(
      "This connection has ended. People who were in the channel can still read the archive.",
    );
    await expect(canvas.getByRole("link", { name: "Sign in with Slack" })).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={ENDED_GATE}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Link replaced"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-gate")).toHaveAttribute(
      "data-gate-state",
      "rotated",
    );
    await expect(canvas.queryByTestId("connect-viewer-gate-sign-in")).toBeNull();
    await expect(canvas.getByRole("link", { name: "Open in Reintersect" })).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={ROTATED_GATE}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="No logo, long workspace name" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ViewerGate
      gate={NO_LOGO_GATE}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Sign in on a phone" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame>
    <ViewerGate
      gate={SLACK_GATE}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Sign in in light mode" parameters={LIGHT}>
  <ViewerStoryFrame>
    <ViewerGate
      gate={SLACK_GATE}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Loading"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("connect-viewer-gate-loading")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await expect(canvas.queryByTestId("connect-viewer-gate")).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={undefined}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Load error"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onRetry.mockClear();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(onRetry).toHaveBeenCalledOnce();
  }}
>
  <ViewerStoryFrame>
    <ViewerGate
      gate={undefined}
      outcome={{ kind: "signIn" }}
      signInHref={STORY_HREF}
      appHref={STORY_HREF}
      loadFailed
      {onRetry}
    />
  </ViewerStoryFrame>
</Story>

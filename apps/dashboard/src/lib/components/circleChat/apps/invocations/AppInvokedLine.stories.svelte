<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import AppInvokedLineStoryHost from "./AppInvokedLineStoryHost.svelte";
  import {
    actionThinking,
    longOptions,
    sharedThinking,
    thinkingCommand,
    thinkingWithoutOptions,
    uninstalledAction,
  } from "./appRowStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Apps/Invoked line",
    component: AppInvokedLineStoryHost,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  const DEPLOYED = "api 4211 is live in production. The rollout finished in 3 minutes.";

  const FILED = "Filed ACME-212: Checkout fails for EU cards.";

  const FILED_TASK = "Filed it as a task for Friday.";

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const lineOf = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-app-invoked-line]");

  const readsAsUsed = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(lineOf(canvasElement)).not.toBeNull(), SETTLE);
    await expect(lineOf(canvasElement)?.textContent).toContain(m.common_labels_you());
    await expect(lineOf(canvasElement)?.textContent).toContain(
      m.app_invocations_used_command({ command: "/deploy" }),
    );
    await expect(
      lineOf(canvasElement)?.querySelector("[data-app-invoked-options]")?.textContent,
    ).toContain("api · prod");
  };

  const jumpsToTheTarget = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(lineOf(canvasElement)).not.toBeNull(), SETTLE);
    await expect(
      lineOf(canvasElement)?.querySelector("[data-app-invoked-jump='message-checkout']"),
    ).not.toBeNull();
    await expect(lineOf(canvasElement)?.textContent).toContain(
      m.app_invocations_used_command({ command: "Create issue" }),
    );
  };

  const keepsTheLabel = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(lineOf(canvasElement)).not.toBeNull(), SETTLE);
    await expect(lineOf(canvasElement)?.textContent).toContain(
      m.app_invocations_used_command({ command: "File as a task" }),
    );
  };
</script>

<Story
  name="Command with options, dark"
  exportName="CommandWithOptionsDark"
  args={{ invocation: thinkingCommand, answer: DEPLOYED, theme: "dark" }}
  play={readsAsUsed}
/>

<Story
  name="Command with options, light"
  exportName="CommandWithOptionsLight"
  args={{ invocation: thinkingCommand, answer: DEPLOYED, theme: "light" }}
/>

<Story
  name="Command without options, dark"
  exportName="CommandWithoutOptionsDark"
  args={{ invocation: thinkingWithoutOptions, answer: DEPLOYED, theme: "dark" }}
/>

<Story
  name="Another member's command, dark"
  exportName="AnotherMembersCommandDark"
  args={{ invocation: sharedThinking, answer: DEPLOYED, theme: "dark" }}
/>

<Story
  name="Message action, dark"
  exportName="MessageActionDark"
  args={{ invocation: actionThinking, answer: FILED, theme: "dark" }}
  play={jumpsToTheTarget}
/>

<Story
  name="Message action, light"
  exportName="MessageActionLight"
  args={{ invocation: actionThinking, answer: FILED, theme: "light" }}
/>

<Story
  name="Message action after the app was uninstalled, dark"
  exportName="MessageActionAfterUninstallDark"
  args={{ invocation: uninstalledAction, answer: FILED_TASK, theme: "dark" }}
  play={keepsTheLabel}
/>

<Story
  name="Message action after the app was uninstalled, light"
  exportName="MessageActionAfterUninstallLight"
  args={{ invocation: uninstalledAction, answer: FILED_TASK, theme: "light" }}
/>

<Story
  name="Long options in a narrow column, dark"
  exportName="LongOptionsInANarrowColumnDark"
  args={{ invocation: longOptions, answer: DEPLOYED, theme: "dark", width: "narrow" }}
/>

<Story
  name="Long options in a narrow column, light"
  exportName="LongOptionsInANarrowColumnLight"
  args={{ invocation: longOptions, answer: DEPLOYED, theme: "light", width: "narrow" }}
/>

<Story
  name="Phone, dark"
  exportName="PhoneDark"
  args={{ invocation: longOptions, answer: DEPLOYED, theme: "dark" }}
  globals={PHONE}
/>

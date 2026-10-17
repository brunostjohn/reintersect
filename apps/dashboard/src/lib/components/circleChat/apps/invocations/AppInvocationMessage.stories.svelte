<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import AppInvocationMessagesStoryHost from "./AppInvocationMessagesStoryHost.svelte";
  import {
    actionThinking,
    actionUnreachable,
    deferredCommand,
    devServerOffline,
    failedRunAgain,
    failedTimeout,
    noticeOnly,
    privateBlock,
    privateNotice,
    privateText,
    sharedThinking,
    stillWaiting,
    thinkingCommand,
  } from "./appRowStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Apps/App rows",
    component: AppInvocationMessagesStoryHost,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const SETTLE = { timeout: 10_000 };

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const rowOf = (canvasElement: HTMLElement, id: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-app-invocation-message="${id}"]`);

  const thinks = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "row-thinking")).not.toBeNull(), SETTLE);

    const row = rowOf(canvasElement, "row-thinking");

    await expect(row?.querySelector("[data-app-thinking]")?.textContent).toContain(
      m.app_invocations_thinking({ app: "Acme Deploys" }),
    );
    await expect(row?.querySelector("[data-app-invoked-line]")?.textContent).toContain(
      m.app_invocations_used_command({ command: "/deploy" }),
    );
    await expect(row?.querySelector("button")).toBeNull();
  };

  const showsOthersWithoutControls = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "row-shared-thinking")).not.toBeNull(), SETTLE);

    const row = rowOf(canvasElement, "row-shared-thinking");

    await expect(row?.querySelector("[data-app-invoked-line]")?.textContent).toContain("Sam");
    await expect(row?.querySelectorAll("button")).toHaveLength(0);
  };

  const dismissesThePrivateAnswer = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(rowOf(canvasElement, "row-private")).not.toBeNull(), SETTLE);

    const row = within(rowOf(canvasElement, "row-private") ?? canvasElement);

    await expect(row.getByText(m.app_invocations_share())).toBeTruthy();
    await expect(row.getByText(m.app_invocations_private_label())).toBeTruthy();
    await userEvent.click(row.getByText(m.common_actions_dismiss()));
    await waitFor(() => expect(rowOf(canvasElement, "row-private")).toBeNull(), SETTLE);
  };
</script>

<Story
  name="Thinking, dark"
  exportName="ThinkingDark"
  args={{ invocations: [thinkingCommand], theme: "dark" }}
  play={thinks}
/>

<Story
  name="Thinking, light"
  exportName="ThinkingLight"
  args={{ invocations: [thinkingCommand], theme: "light" }}
/>

<Story
  name="Still waiting, dark"
  exportName="StillWaitingDark"
  args={{ invocations: [stillWaiting], theme: "dark" }}
/>

<Story
  name="Deferred, dark"
  exportName="DeferredDark"
  args={{ invocations: [deferredCommand], theme: "dark" }}
/>

<Story
  name="Message action thinking, dark"
  exportName="MessageActionThinkingDark"
  args={{ invocations: [actionThinking], theme: "dark" }}
/>

<Story
  name="Another member's command is thinking, dark"
  exportName="AnotherMembersCommandIsThinkingDark"
  args={{ invocations: [sharedThinking], theme: "dark" }}
  play={showsOthersWithoutControls}
/>

<Story
  name="Another member's command is thinking, light"
  exportName="AnotherMembersCommandIsThinkingLight"
  args={{ invocations: [sharedThinking], theme: "light" }}
/>

<Story
  name="Failed with Run again, dark"
  exportName="FailedWithRunAgainDark"
  args={{ invocations: [failedRunAgain], theme: "dark" }}
/>

<Story
  name="Failed with Run again, light"
  exportName="FailedWithRunAgainLight"
  args={{ invocations: [failedRunAgain], theme: "light" }}
/>

<Story
  name="Timed out, dark"
  exportName="TimedOutDark"
  args={{ invocations: [failedTimeout], theme: "dark" }}
/>

<Story
  name="Dev server offline, dark"
  exportName="DevServerOfflineDark"
  args={{ invocations: [devServerOffline], theme: "dark" }}
/>

<Story
  name="Message action unreachable, dark"
  exportName="MessageActionUnreachableDark"
  args={{ invocations: [actionUnreachable], theme: "dark" }}
/>

<Story
  name="Private answer, dark"
  exportName="PrivateAnswerDark"
  args={{ invocations: [privateText], theme: "dark" }}
/>

<Story
  name="Dismissing a private answer"
  exportName="DismissingAPrivateAnswer"
  args={{ invocations: [privateText], theme: "dark" }}
  play={dismissesThePrivateAnswer}
/>

<Story
  name="Private answer, light"
  exportName="PrivateAnswerLight"
  args={{ invocations: [privateText], theme: "light" }}
/>

<Story
  name="Private answer with a block, dark"
  exportName="PrivateAnswerWithABlockDark"
  args={{ invocations: [privateBlock], theme: "dark" }}
/>

<Story
  name="Private answer with a notice, dark"
  exportName="PrivateAnswerWithANoticeDark"
  args={{ invocations: [privateNotice], theme: "dark" }}
/>

<Story
  name="Private answer with a notice, light"
  exportName="PrivateAnswerWithANoticeLight"
  args={{ invocations: [privateNotice], theme: "light" }}
/>

<Story
  name="Notice, dark"
  exportName="NoticeDark"
  args={{ invocations: [noticeOnly], theme: "dark" }}
/>

<Story
  name="Stream end in invocation order, dark"
  exportName="StreamEndInInvocationOrderDark"
  args={{
    invocations: [noticeOnly, privateText, failedRunAgain, sharedThinking, thinkingCommand],
    theme: "dark",
  }}
/>

<Story
  name="Phone, dark"
  exportName="PhoneDark"
  args={{ invocations: [privateNotice, failedRunAgain, thinkingCommand], theme: "dark" }}
  globals={PHONE}
/>

<Story
  name="Phone, light"
  exportName="PhoneLight"
  args={{ invocations: [privateNotice, failedRunAgain, thinkingCommand], theme: "light" }}
  globals={PHONE}
/>

<Story name="Nothing open" exportName="NothingOpen" args={{ invocations: [], theme: "dark" }} />

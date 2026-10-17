<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import AppPrivateAnswerCard from "./AppPrivateAnswerCard.svelte";
  import {
    failedAction,
    failedActionAfterUninstall,
    failedDevOffline,
    failedTimeout,
    failedWithMessage,
    privateAnswer,
    privateAnswerWithBlock,
    privateAnswerWithNotice,
  } from "./invocationStoryFixtures";

  const { Story } = defineMeta({ title: "Dashboard/Circle chat/Apps/Private answer card" });

  const noop = () => undefined;

  interface PlayContext {
    readonly canvasElement: HTMLElement;
  }

  const cardOf = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-app-private-answer]");

  const keepsTheLabel = async ({ canvasElement }: PlayContext) => {
    await waitFor(() => expect(cardOf(canvasElement)).not.toBeNull());
    await expect(cardOf(canvasElement)?.textContent).toContain(
      m.app_invocations_failed_title({ app: "Linear", command: "File as a task" }),
    );
  };

  const asksForTheDevServer = async ({ canvasElement }: PlayContext) => {
    await expect(
      await within(canvasElement).findByText(
        m.app_invocations_failed_dev_offline({ app: "Linear" }),
      ),
    ).toBeVisible();
  };
</script>

<Story name="Private answer">
  <PrimitiveStoryFrame>
    <AppPrivateAnswerCard invocation={privateAnswer} onShare={noop} onDismiss={noop} />
  </PrimitiveStoryFrame>
</Story>

<Story name="Private answer with a block">
  <PrimitiveStoryFrame>
    <AppPrivateAnswerCard invocation={privateAnswerWithBlock} onShare={noop} onDismiss={noop} />
  </PrimitiveStoryFrame>
</Story>

<Story name="Private answer with a notice">
  <PrimitiveStoryFrame>
    <AppPrivateAnswerCard invocation={privateAnswerWithNotice} onShare={noop} onDismiss={noop} />
  </PrimitiveStoryFrame>
</Story>

<Story name="Sharing">
  <PrimitiveStoryFrame>
    <AppPrivateAnswerCard invocation={privateAnswer} sharing onShare={noop} onDismiss={noop} />
  </PrimitiveStoryFrame>
</Story>

<Story name="Failed with the app's message">
  <PrimitiveStoryFrame>
    <AppPrivateAnswerCard
      invocation={failedWithMessage}
      onShare={noop}
      onDismiss={noop}
      onRunAgain={noop}
    />
  </PrimitiveStoryFrame>
</Story>

<Story name="Timed out">
  <PrimitiveStoryFrame>
    <AppPrivateAnswerCard
      invocation={failedTimeout}
      onShare={noop}
      onDismiss={noop}
      onRunAgain={noop}
    />
  </PrimitiveStoryFrame>
</Story>

<Story name="Message action unreachable">
  <PrimitiveStoryFrame width="narrow">
    <AppPrivateAnswerCard invocation={failedAction} onShare={noop} onDismiss={noop} />
  </PrimitiveStoryFrame>
</Story>

<Story name="Message action after the app was uninstalled" play={keepsTheLabel}>
  <PrimitiveStoryFrame width="narrow">
    <AppPrivateAnswerCard invocation={failedActionAfterUninstall} onShare={noop} onDismiss={noop} />
  </PrimitiveStoryFrame>
</Story>

<Story name="Dev server offline" play={asksForTheDevServer}>
  <PrimitiveStoryFrame>
    <AppPrivateAnswerCard
      invocation={failedDevOffline}
      onShare={noop}
      onDismiss={noop}
      onRunAgain={noop}
    />
  </PrimitiveStoryFrame>
</Story>

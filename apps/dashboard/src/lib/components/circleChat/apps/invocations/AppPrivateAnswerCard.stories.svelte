<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import AppPrivateAnswerCard from "./AppPrivateAnswerCard.svelte";
  import {
    failedAction,
    failedTimeout,
    failedWithMessage,
    privateAnswer,
    privateAnswerWithBlock,
    privateAnswerWithNotice,
  } from "./invocationStoryFixtures";

  const { Story } = defineMeta({ title: "Dashboard/Circle chat/Apps/Private answer card" });

  const noop = () => undefined;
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

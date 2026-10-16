<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Option } from "effect";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import AppInvocationNoticeCard from "./AppInvocationNoticeCard.svelte";
  import { invocationNoticeOf } from "./invocationPresentation";
  import {
    dangerNotice,
    infoNotice,
    longNotice,
    successNotice,
    warningNotice,
  } from "./invocationStoryFixtures";

  const { Story } = defineMeta({ title: "Dashboard/Circle chat/Apps/Notice card" });

  const noop = () => undefined;

  const noticeOf = (value: unknown) => Option.getOrThrow(invocationNoticeOf(value));
</script>

<Story name="Success">
  <PrimitiveStoryFrame>
    <AppInvocationNoticeCard
      invocation={successNotice}
      notice={noticeOf(successNotice.notice)}
      onDismiss={noop}
    />
  </PrimitiveStoryFrame>
</Story>

<Story name="Info">
  <PrimitiveStoryFrame>
    <AppInvocationNoticeCard
      invocation={infoNotice}
      notice={noticeOf(infoNotice.notice)}
      onDismiss={noop}
    />
  </PrimitiveStoryFrame>
</Story>

<Story name="Warning">
  <PrimitiveStoryFrame>
    <AppInvocationNoticeCard
      invocation={warningNotice}
      notice={noticeOf(warningNotice.notice)}
      onDismiss={noop}
    />
  </PrimitiveStoryFrame>
</Story>

<Story name="Danger">
  <PrimitiveStoryFrame>
    <AppInvocationNoticeCard
      invocation={dangerNotice}
      notice={noticeOf(dangerNotice.notice)}
      onDismiss={noop}
    />
  </PrimitiveStoryFrame>
</Story>

<Story name="Long notice, narrow">
  <PrimitiveStoryFrame width="narrow">
    <AppInvocationNoticeCard
      invocation={longNotice}
      notice={noticeOf(longNotice.notice)}
      onDismiss={noop}
    />
  </PrimitiveStoryFrame>
</Story>

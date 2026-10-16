<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppInvocationStackStoryHost from "./AppInvocationStackStoryHost.svelte";
  import {
    dangerNotice,
    failedWithMessage,
    privateAnswer,
    privateAnswerWithNotice,
    runningCommand,
    sentAction,
    successNotice,
  } from "./invocationStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Apps/Open invocations",
    component: AppInvocationStackStoryHost,
  });
</script>

<Story
  name="Lines and cards"
  args={{ invocations: [runningCommand, sentAction, privateAnswer, failedWithMessage] }}
/>

<Story
  name="Notices where the lines were"
  args={{ invocations: [successNotice, privateAnswerWithNotice, dangerNotice] }}
/>

<Story name="Nothing open" args={{ invocations: [] }} />

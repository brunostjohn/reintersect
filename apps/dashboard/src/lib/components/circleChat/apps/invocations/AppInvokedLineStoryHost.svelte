<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { AppInvocationRow } from "./types";
  import { Timestamp } from "@reintersect/ui";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { ActorAvatar, ActorChip } from "$lib/components/identity";
  import AppInvokedLine from "./AppInvokedLine.svelte";
  import {
    APP_ROW_STORY_APPS,
    APP_ROW_STORY_ME,
    APP_ROW_STORY_VIEWER,
  } from "./appRowStoryFixtures";
  import { invocationAppIdentity, invokedBy } from "./invokedBy";

  interface Props {
    invocation: AppInvocationRow;
    answer: string;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { invocation, answer, theme, width = "column" }: Props = $props();

  const identity = $derived(invocationAppIdentity(invocation));
  const line = $derived(
    invokedBy(
      {
        ...invocation,
        invokerMemberId: invocation.invokerMemberId ?? APP_ROW_STORY_VIEWER,
        invoker: invocation.invoker ?? APP_ROW_STORY_ME,
      },
      APP_ROW_STORY_VIEWER,
    ),
  );

  provideIntegrationInstalledApps(
    new IntegrationInstalledApps(() => ({ apps: APP_ROW_STORY_APPS, connectors: [] })),
  );
</script>

<ChatStoryProvider
  viewFor={() => ({ current: undefined, details: COMPLETE })}
  memberId={APP_ROW_STORY_VIEWER}
  {theme}
  {width}
>
  <div class="mx-auto w-full max-w-3xl py-2" data-app-invoked-line-story="">
    <div class="block px-4 pb-0.5 pt-2">
      <AppInvokedLine invokedBy={line} />
      <div class="flex gap-3">
        <div class="relative w-8 shrink-0">
          <ActorAvatar {identity} sizes="32px" class="size-8" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <p class="truncate text-sm font-semibold leading-5">{identity.name}</p>
            <ActorChip {identity} size="row" />
            <Timestamp
              size="xs"
              time={invocation.createdAt}
              variant="timeOfDay"
              live={false}
              class="shrink-0"
            />
          </div>
          <p class="text-sm leading-[1.5]">{answer}</p>
        </div>
      </div>
    </div>
  </div>
</ChatStoryProvider>

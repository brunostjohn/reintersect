<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { AppInvocationRow } from "./types";
  import { Option, Schema } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { provideIntegrationMessageActionRunner } from "$lib/components/editor/adapters/integrationMessageActionContext";
  import AppInvocationMessages from "./AppInvocationMessages.svelte";
  import { APP_ROW_STORY_APPS, APP_ROW_STORY_VIEWER, appRowViewFor } from "./appRowStoryFixtures";

  interface Props {
    invocations: ReadonlyArray<AppInvocationRow>;
    theme?: StoryTheme;
    width?: StoryWidth;
    inline?: boolean;
  }

  const { invocations, theme, width = "column", inline = true }: Props = $props();

  const DismissArgs = Schema.Struct({ invocationId: Schema.String });

  const dismissed = new SvelteSet<string>();

  const shown = $derived(invocations.filter(({ id }) => !dismissed.has(id)));

  const mutate = ({ args }: StoryZeroMutation) => {
    Option.map(Schema.decodeUnknownOption(DismissArgs)(args), ({ invocationId }) =>
      dismissed.add(invocationId),
    );

    return Promise.resolve();
  };

  provideIntegrationInstalledApps(
    new IntegrationInstalledApps(() => ({ apps: APP_ROW_STORY_APPS, connectors: [] })),
  );
  provideIntegrationMessageActionRunner(() => new Promise(() => undefined));
</script>

<ChatStoryProvider
  viewFor={(queryName) => appRowViewFor(queryName) ?? { current: undefined, details: COMPLETE }}
  {mutate}
  memberId={APP_ROW_STORY_VIEWER}
  {theme}
  {width}
>
  <div class="mx-auto w-full max-w-3xl py-2" data-app-rows-story="">
    <AppInvocationMessages invocations={shown} {inline} />
  </div>
</ChatStoryProvider>

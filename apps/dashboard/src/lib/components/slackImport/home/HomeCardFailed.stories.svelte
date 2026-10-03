<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import HomeCardFailed from "./HomeCardFailed.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Home card failed",
    component: HomeCardFailed,
  });

  const noop = () => undefined;
</script>

<Story asChild name="Access removed">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", stage: "files", code: "slackAuthRevoked", messages: 1204 }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

<Story asChild name="Circles not created">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", stage: "circles", code: "internal", messages: 0 }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

<Story asChild name="Unknown stage">
  <div class="w-[343px]">
    <HomeCardFailed
      view={{ kind: "failed", stage: null, code: null, messages: 0 }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

<Story asChild name="Retrying">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", stage: "messages", code: null, messages: 320 }}
      needsReconnect={false}
      retrying
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

<Story asChild name="Needs reconnect">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", stage: "files", code: "slackAuthRevoked", messages: 1204 }}
      needsReconnect
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

<Story asChild name="Starting over">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", stage: "files", code: "slackAuthRevoked", messages: 1204 }}
      needsReconnect
      retrying={false}
      startingOver
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

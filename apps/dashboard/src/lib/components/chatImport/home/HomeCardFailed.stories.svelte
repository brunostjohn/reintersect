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
      view={{ kind: "failed", provider: "slack", stage: "files", code: "authRevoked", messages: 1204 }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
      onAddBot={noop}
      onUploadExport={noop}
    />
  </div>
</Story>

<Story asChild name="Circles not created">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", provider: "slack", stage: "circles", code: "internal", messages: 0 }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
      onAddBot={noop}
      onUploadExport={noop}
    />
  </div>
</Story>

<Story asChild name="Unknown stage">
  <div class="w-[343px]">
    <HomeCardFailed
      view={{ kind: "failed", provider: "slack", stage: null, code: null, messages: 0 }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
      onAddBot={noop}
      onUploadExport={noop}
    />
  </div>
</Story>

<Story asChild name="Retrying">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", provider: "slack", stage: "messages", code: null, messages: 320 }}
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
      view={{ kind: "failed", provider: "slack", stage: "files", code: "authRevoked", messages: 1204 }}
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
      view={{ kind: "failed", provider: "slack", stage: "files", code: "authRevoked", messages: 1204 }}
      needsReconnect
      retrying={false}
      startingOver
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

<Story asChild name="Discord, bot removed">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{
        kind: "failed",
        provider: "discord",
        stage: "messages",
        code: "botRemoved",
        messages: 6420,
      }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
      onAddBot={noop}
      onUploadExport={noop}
    />
  </div>
</Story>

<Story asChild name="Discord, missing Administrator">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{
        kind: "failed",
        provider: "discord",
        stage: "snapshot",
        code: "missingPermissions",
        messages: 0,
      }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
      onAddBot={noop}
      onUploadExport={noop}
    />
  </div>
</Story>

<Story asChild name="Discord, export with formatting">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{
        kind: "failed",
        provider: "discord",
        stage: "export",
        code: "exportMarkdownRendered",
        messages: 0,
      }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
      onAddBot={noop}
      onUploadExport={noop}
    />
  </div>
</Story>

<Story asChild name="Discord, needs reconnect">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{ kind: "failed", provider: "discord", stage: "files", code: null, messages: 6420 }}
      needsReconnect
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
    />
  </div>
</Story>

<Story asChild name="Discord, adding the bot again">
  <div class="w-[560px]">
    <HomeCardFailed
      view={{
        kind: "failed",
        provider: "discord",
        stage: "messages",
        code: "botRemoved",
        messages: 6420,
      }}
      needsReconnect={false}
      retrying={false}
      startingOver={false}
      onRetry={noop}
      onStartOver={noop}
      addingBot
      onAddBot={noop}
      onUploadExport={noop}
    />
  </div>
</Story>

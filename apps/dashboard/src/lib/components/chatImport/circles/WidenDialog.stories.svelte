<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Option } from "effect";
  import { STORY_CHANNELS } from "./circlesStoryFixtures";
  import { DISCORD_MANY_PRIVATE_SOURCE, DISCORD_STORY_CHANNELS } from "./discordCirclesFixtures";
  import WidenDialog from "./WidenDialog.svelte";

  const SLACK_PRIVATE = STORY_CHANNELS.filter(({ isPrivate }) => isPrivate);

  const DISCORD_PRIVATE = DISCORD_STORY_CHANNELS.filter(({ isPrivate }) => isPrivate);

  const MANY_PRIVATE = DISCORD_MANY_PRIVATE_SOURCE.channels.filter(
    ({ isPrivate, groupId }) => isPrivate && groupId !== null,
  );

  const LONG_NAMES = MANY_PRIVATE.filter(({ name }) => name.length > 40);

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Make a circle public",
    component: WidenDialog,
    args: { open: true, onConfirm: () => undefined },
  });
</script>

<Story name="One private channel" args={{ circle: "Customers", channels: SLACK_PRIVATE }} />

<Story name="Mixed circle, Discord" args={{ circle: "Engineering", channels: DISCORD_PRIVATE }} />

<Story name="Long names" args={{ circle: "Leadership and board", channels: LONG_NAMES }} />

<Story name="Many private channels" args={{ circle: "Engineering", channels: MANY_PRIVATE }} />

<Story
  name="Private channels in General"
  args={{ circle: "General", channels: SLACK_PRIVATE, general: true }}
/>

<Story
  name="Export with visibility unknown"
  args={{
    circle: "Engineering",
    channels: DISCORD_STORY_CHANNELS.slice(2, 6),
    note: Option.some(m.chat_import_widen_unknown_note()),
  }}
/>

<Story
  name="Many private channels at phone width"
  args={{ circle: "Engineering", channels: MANY_PRIVATE }}
  globals={PHONE}
/>

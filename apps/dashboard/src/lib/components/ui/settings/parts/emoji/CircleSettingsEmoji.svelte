<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import CircleSettingsPage from "$lib/components/ui/settings/parts/circle/CircleSettingsPage.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import CustomEmojiManager from "./CustomEmojiManager.svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: slug }));

  const circle = $derived(circleQuery.current);
</script>

<CircleSettingsPage
  {slug}
  title={m.common_labels_emoji()}
  description={m.settings_workspace_emoji_circle_description()}
>
  {#if circle}
    <CustomEmojiManager emojiScope={{ kind: "circle", teamId: circle.id, teamName: circle.name }} />
  {/if}
</CircleSettingsPage>

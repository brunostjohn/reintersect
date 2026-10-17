<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { postCounts } from "@reintersect/zero/helpers";
  import { SwitchTag } from "$lib/components/circleChat/primitives";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    teamId: string;
    threadId: string;
    title: string;
    focused: boolean;
    onselect: () => void;
    onpreview: (previewing: boolean) => void;
  }

  const { teamId, threadId, title, focused, onselect, onpreview }: Props = $props();

  const threadQuery = useZeroQuery(
    () => queries.appStreams.conversationByPostId({ teamId, postId: threadId }),
    { ttl: "1m" },
  );

  const count = $derived(
    threadQuery.current?.id === threadId
      ? postCounts(threadQuery.current).appEventCount
      : undefined,
  );
  const accessibleName = $derived(
    count === undefined ? undefined : m.circles_apps_log_topic_label({ title, count }),
  );
  const tooltip = $derived(
    count === undefined ? undefined : m.circles_apps_log_topic_tooltip({ title, count }),
  );
</script>

<SwitchTag
  label={{ conversationId: threadId, title }}
  variant="inline"
  pressed={focused}
  tabindex={-1}
  {accessibleName}
  {tooltip}
  class="max-w-full text-[11px] font-normal"
  {onselect}
  {onpreview}
/>

<script lang="ts">
  import { untrack } from "svelte";
  import { setMentionDataAdapter } from "./dataAdapter";
  import { mentionDataStub } from "./mentionDataFixtures";
  import StaticMention from "./StaticMention.svelte";

  interface Props {
    memberId: string;
    mentionId?: string;
    text?: string;
    itemType?: string;
    emoji?: string;
    contextLabel?: string;
  }

  const {
    memberId,
    mentionId = memberId,
    text = "Ada Lovelace",
    itemType = "person",
    emoji,
    contextLabel,
  }: Props = $props();

  setMentionDataAdapter(mentionDataStub({ selfMemberId: untrack(() => memberId) }));
</script>

<StaticMention id={mentionId} {text} {itemType} {emoji} {contextLabel} />

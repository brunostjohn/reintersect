<script lang="ts">
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import type { EmojiPick } from "$lib/customEmoji";

  interface Props {
    fullWidth?: boolean;
    surface?: string;
    teamId?: string | null;
    onSelect?: (emoji: Emoji) => void;
    onPick?: (pick: EmojiPick) => void;
  }

  const { fullWidth = false, surface, teamId = null, onSelect, onPick }: Props = $props();

  const PARTY: Emoji = {
    id: "tada",
    name: "Party Popper",
    keywords: [],
    skins: [{ unified: "1f389", native: "🎉" }],
    version: 1,
  };

  const pick = () => {
    onSelect?.(PARTY);
    onPick?.({ kind: "standard", emoji: PARTY });
  };
</script>

<button
  type="button"
  data-testid={onPick ? "workspaceEmojiPicker" : "plainEmojiPicker"}
  data-full-width={fullWidth}
  data-surface={surface}
  data-team-id={teamId}
  onclick={pick}
>
  {PARTY.skins[0]?.native}
</button>

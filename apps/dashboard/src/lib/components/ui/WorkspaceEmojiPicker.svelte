<script lang="ts">
  import type { CustomEmojiPickSurface } from "@reintersect/tiptap-svelte";
  import type {
    CustomEmojiPickerItem,
    CustomEmojiPickerSectionSource,
  } from "@reintersect/ui/emojiPicker";
  import type { EmojiPick } from "$lib/customEmoji";
  import { EmojiPicker } from "@reintersect/ui/emojiPicker";
  import { gotoWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { buildCustomEmojiSections, useCustomEmojiStore } from "$lib/customEmoji";

  interface Props {
    teamId?: string | null;
    surface: CustomEmojiPickSurface;
    fullWidth?: boolean;
    anchoredHeader?: boolean;
    onPick: (pick: EmojiPick) => void;
  }

  const {
    teamId = null,
    surface,
    fullWidth = false,
    anchoredHeader = false,
    onPick,
  }: Props = $props();

  const store = useCustomEmojiStore();

  const sections = $derived(
    buildCustomEmojiSections({
      offered: store.offered,
      circles: store.circles,
      workspace: store.workspace,
      currentTeamId: teamId,
    }),
  );

  const handleCustomSelect = (item: CustomEmojiPickerItem) => {
    const record = store.byId(item.id);
    if (record) store.onPicked?.(record, surface);

    onPick({ kind: "custom", item });
  };

  const handleAdd = (source: CustomEmojiPickerSectionSource) => {
    const circle = source.kind === "circle" ? store.circleById(source.teamId) : undefined;

    gotoWithinSettings(
      circle ? `/settings/circle/${circle.slug}/emoji` : "/settings/workspace/emoji",
    );
  };
</script>

<EmojiPicker
  {fullWidth}
  {anchoredHeader}
  customEmoji={{ sections, onSelect: handleCustomSelect, onAdd: handleAdd }}
  onSelect={(emoji) => onPick({ kind: "standard", emoji })}
/>

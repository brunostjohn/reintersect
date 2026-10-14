<script lang="ts">
  import type { VideoReactionPickerArgs } from "@reintersect/ui/video-player";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import type { ReplyWithContent } from "$lib/components/circleChat/quotes/types";
  import { VideoAssetPlayer } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import { attachmentAspectRatio } from "$lib/components/agents/model/messageAttachmentViews";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import WorkspaceEmojiPicker from "$lib/components/ui/WorkspaceEmojiPicker.svelte";
  import { reactionKeyForPick } from "$lib/customEmoji";
  import { provideChatVideoMoments } from "./chatVideoMoments.svelte";
  import { videoFrameWidth } from "./trayLayout";
  import { useVideoMediaArming } from "./videoMediaArming.svelte";

  interface Props {
    view: MessageAttachmentView;
    onreply?: ReplyWithContent;
  }

  const { view, onreply }: Props = $props();

  const interaction = useChatInteraction();
  const arming = useVideoMediaArming();

  if (untrack(() => onreply) !== undefined) {
    provideChatVideoMoments({ reply: () => onreply, reactionPicker: videoReactionPicker });
  }
</script>

{#snippet videoReactionPicker({ onSelect, fullWidth }: VideoReactionPickerArgs)}
  <WorkspaceEmojiPicker
    {fullWidth}
    surface="reaction"
    teamId={interaction.surface.reactionTeamId}
    onPick={(pick) => onSelect(reactionKeyForPick(pick))}
  />
{/snippet}

<div
  class="w-full"
  style:max-width={videoFrameWidth(view)}
  data-tray-video={view.fileUploadId}
  {@attach arming.attach}
>
  <VideoAssetPlayer
    fileUploadId={view.fileUploadId}
    title={view.fileName}
    size={view.fileSize}
    type={view.mimeType}
    aspectRatio={attachmentAspectRatio(view)}
    surface="reply"
    deferMedia={!arming.armed}
  />
</div>

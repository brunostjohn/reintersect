import type {
  VideoMomentPost,
  VideoMomentReactionPicker,
} from "$lib/components/teams/postView/postVideoMoments.svelte";
import { stripVideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { provideVideoPlayerRegistry, setVideoMomentActions } from "@reintersect/tiptap-svelte";
import { Option } from "effect";
import { untrack } from "svelte";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";
import { providePostVideoMoments } from "$lib/components/teams/postView/postVideoMoments.svelte";
import { useVideoMomentParams } from "$lib/hooks";

export const providePostVideo = (
  getPost: () => VideoMomentPost,
  reactionPicker: VideoMomentReactionPicker,
) => {
  const players = provideVideoPlayerRegistry();
  const moments = providePostVideoMoments(getPost, reactionPicker);
  setVideoMomentActions(moments.actionsFor({ kind: "post" }));

  const momentParams = useVideoMomentParams();
  $effect(() => {
    const moment = momentParams.current;
    if (Option.isNone(moment)) return;

    untrack(() => {
      players.requestSeek(moment.value.fileUploadId, moment.value.timeMs);
      const url = new URL(page.url);
      url.search = stripVideoMomentSearch(page.url.searchParams).toString();
      replaceState(url, page.state);
    });
  });
};

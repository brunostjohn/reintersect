import { parseVideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { page } from "$app/state";

export const useVideoMomentParams = () => {
  const moment = $derived(parseVideoMomentSearch(page.url.searchParams));

  return {
    get current() {
      return moment;
    },
  };
};

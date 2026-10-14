import { stripVideoMomentSearch } from "@reintersect/effect/schema/videoMoments";
import { replaceState } from "$app/navigation";
import { page } from "$app/state";

export const clearViewerVideoMoment = () => {
  const url = new URL(page.url);

  url.search = stripVideoMomentSearch(page.url.searchParams).toString();
  replaceState(url, page.state);
};

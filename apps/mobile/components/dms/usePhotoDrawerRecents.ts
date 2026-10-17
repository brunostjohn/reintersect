import { useInfiniteQuery } from "@tanstack/react-query";
import { Array } from "effect";
import * as MediaLibrary from "expo-media-library/legacy";

const RECENT_PHOTOS_PAGE_SIZE = 60;
const SORT_NEWEST_FIRST: MediaLibrary.SortByValue[] = [["creationTime", false]];

const NO_ACCESS: MediaLibrary.PagedInfo<MediaLibrary.Asset> = {
  assets: [],
  endCursor: "",
  hasNextPage: false,
  totalCount: 0,
};

export const usePhotoDrawerRecents = (open: boolean) => {
  const [permission, requestPermission] = MediaLibrary.usePermissions();
  const recents = useInfiniteQuery({
    enabled: open,
    queryKey: ["photoDrawerRecents"],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const response = permission?.granted ? permission : await requestPermission();
      if (!response.granted) return NO_ACCESS;

      return MediaLibrary.getAssetsAsync({
        after: pageParam,
        first: RECENT_PHOTOS_PAGE_SIZE,
        mediaType: "photo",
        sortBy: SORT_NEWEST_FIRST,
      });
    },
    getNextPageParam: (page) => (page.hasNextPage ? page.endCursor : undefined),
  });

  const loadMore = () => {
    if (recents.hasNextPage && !recents.isFetchingNextPage && !recents.isError) {
      void recents.fetchNextPage();
    }
  };

  return {
    assets: Array.flatMap(recents.data?.pages ?? [], (page) => page.assets),
    denied: permission !== null && !permission.granted,
    loadingMore: recents.isFetchingNextPage,
    loadMore,
  };
};

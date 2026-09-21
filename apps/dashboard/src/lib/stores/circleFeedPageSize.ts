import { useIsPhone } from "@reintersect/ui";
import { CIRCLE_FEED_MOBILE_PAGE_SIZE, CIRCLE_FEED_PAGE_SIZE } from "@reintersect/zero";
import { createContext, untrack } from "svelte";

const [useCircleFeedPageSize, setCircleFeedPageSize] = createContext<number>();

export const provideCircleFeedPageSize = () => {
  const isPhone = useIsPhone();
  const pageSize = untrack(() =>
    isPhone.current ? CIRCLE_FEED_MOBILE_PAGE_SIZE : CIRCLE_FEED_PAGE_SIZE,
  );

  setCircleFeedPageSize(pageSize);
  return pageSize;
};

export { useCircleFeedPageSize };

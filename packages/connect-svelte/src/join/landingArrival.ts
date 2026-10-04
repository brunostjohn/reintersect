export const JOIN_FROM_PARAM = "from";

export const JOIN_FROM_LANDING = "landing";

export const arrivedFromJoinLanding = (url: URL) =>
  url.searchParams.get(JOIN_FROM_PARAM) === JOIN_FROM_LANDING;

export const withoutJoinLandingArrival = (url: URL) => {
  const next = new URL(url);
  next.searchParams.delete(JOIN_FROM_PARAM);

  return next;
};

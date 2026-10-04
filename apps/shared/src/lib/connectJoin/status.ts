import { JoinInviteState } from "@reintersect/connect-svelte/join";
import { SHARED_STATUS_HEADER } from "$lib/constants";

const HTTP_OK = 200;

const HTTP_NOT_FOUND = 404;

const HTTP_GONE = 410;

const HTTP_SERVICE_UNAVAILABLE = 503;

const JOIN_CACHE_CONTROL = "private, no-store";

export const joinInviteStatus = JoinInviteState.$match({
  Open: () => HTTP_OK,
  Closed: () => HTTP_GONE,
  Unknown: () => HTTP_NOT_FOUND,
  Unavailable: () => HTTP_SERVICE_UNAVAILABLE,
});

export const joinLandingStatus = (slackTimedOut: boolean) =>
  slackTimedOut ? HTTP_OK : HTTP_NOT_FOUND;

export const joinPageHeaders = (status: number) => {
  const cacheControl = { "cache-control": JOIN_CACHE_CONTROL };

  return status === HTTP_OK
    ? cacheControl
    : { ...cacheControl, [SHARED_STATUS_HEADER]: String(status) };
};

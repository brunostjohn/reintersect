import { API_URL } from "./constants";

type ReducedEvent = Pick<Event, "stopImmediatePropagation" | "stopPropagation" | "preventDefault">;

export const createNonPropagatingHandler =
  <E extends ReducedEvent>(fn: (e: E) => void | (() => void) | Promise<void>) =>
  (e: E) => {
    e.stopImmediatePropagation();
    e.stopPropagation();
    e.preventDefault();
    fn(e);
  };

export type TimeoutId = ReturnType<typeof setTimeout>;
export type IntervalId = ReturnType<typeof setInterval>;

export const wrapApollo = (key?: string | null) => {
  if (!key) return undefined;
  const subdomain = import.meta.env.APP_DEPLOYMENT_ENV as string;
  if (subdomain === "production") {
    return `https://apollo.cdn.reintersect.com/${key}`;
  }

  return `https://${subdomain === "undeployed" ? "local-dev" : subdomain}.apollo.cdn-internal.corp.reintersect.com/${key}`;
};

export const getRedirectUrl = (type: string, id: string) => {
  if (!id) return undefined;
  return `${API_URL}/asset/${type}/${id}`;
};

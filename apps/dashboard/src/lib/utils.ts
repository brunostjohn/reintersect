import { captureException } from "@sentry/sveltekit";
import { toast } from "svelte-sonner";
import { dev as svelteDev } from "$app/environment";
import { API_URL } from "$lib/constants";

export const dev = !!(svelteDev || import.meta.env.VITE_PLAYWRIGHT);

export function invariant(condition: unknown, message?: string): asserts condition {
  if (!condition) throw new Error(message);
}

export type ExclusiveEventHintOrCaptureContext = Parameters<typeof captureException>[1];

type ReducedEvent = Pick<Event, "stopImmediatePropagation" | "stopPropagation" | "preventDefault">;

export const createNonPropagatingHandler =
  <E extends ReducedEvent>(fn: (e: E) => void | (() => void) | Promise<void>) =>
  (e: E) => {
    e.stopImmediatePropagation();
    e.stopPropagation();
    e.preventDefault();
    void fn(e);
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

export const standardErrorHandler = (
  msg: string,
  e: unknown,
  hint?: ExclusiveEventHintOrCaptureContext,
) => {
  captureException(e, hint);
  if (dev) console.error(e);
  toast.error(msg, {
    description: dev ? JSON.stringify(e) : "Please try again later.",
  });
};

export const standardErrorHandlerFactory =
  (msg: string, hint?: ExclusiveEventHintOrCaptureContext) => (e: unknown) => {
    standardErrorHandler(msg, e, hint);
  };

export const getRedirectUrl = (type: string, id: string) => {
  if (!id) return undefined;
  return `${API_URL}/asset/${type}/${id}`;
};

export const testIdProps = (testId: string) =>
  import.meta.env.VITE_PLAYWRIGHT ? { "data-testid": testId } : {};

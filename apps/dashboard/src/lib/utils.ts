import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/sveltekit";
import { platform } from "@todesktop/client-core";
import { toast } from "svelte-sonner";
import { dev as svelteDev } from "$app/environment";
import { API_URL } from "$lib/constants";
import { useIsDesktop } from "$lib/hooks/useIsDesktop.svelte";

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

const ABSOLUTE_URL = /^https?:\/\//i;

export const wrapApollo = (key?: string | null) => {
  if (!key) return undefined;
  if (ABSOLUTE_URL.test(key)) return key;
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
    description: dev ? JSON.stringify(e) : m.common_feedback_try_again_sentence(),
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

export const toolkitLogoUrl = (slug?: string) => {
  if (!slug) return undefined;
  return `${API_URL}/toolkit-logo/${encodeURIComponent(slug)}?v=2`;
};

export const testIdProps = (testId: string) =>
  import.meta.env.VITE_PLAYWRIGHT ? { "data-testid": testId } : {};

/**
 * Leave the SPA for an external http(s) destination. On the web this navigates
 * the current tab; in the desktop app it opens the system browser instead —
 * same-frame navigation would strand the frameless window outside the app with
 * no chrome to get back.
 */
export const leaveAppForUrl = async (url: string) => {
  if (useIsDesktop().current) {
    await platform.os.openURL(url);
    return;
  }

  window.location.href = url;
};

/**
 * Open an external http(s) destination without replacing the dashboard. Context-menu
 * actions use this for searches and links, where losing the current conversation would
 * be surprising.
 */
export const openUrlInNewContext = (url: string) => {
  if (useIsDesktop().current) {
    void platform.os.openURL(url);
    return;
  }

  window.open(url, "_blank", "noopener,noreferrer");
};

export const getUrl = (href: string | null | undefined, base?: string) => {
  if (!href) return null;

  try {
    const url = new URL(href, base);
    return url;
  } catch {
    return null;
  }
};

import type { Handle } from "@sveltejs/kit";
import { redirect } from "@sveltejs/kit";

const LEGACY_REDIRECTS: ReadonlyMap<string, string> = new Map([
  ["/about", "/"],
  ["/manifesto", "/"],
]);

export const handle: Handle = ({ event, resolve }) => {
  const legacyTarget = LEGACY_REDIRECTS.get(event.url.pathname);
  if (legacyTarget) redirect(301, legacyTarget);

  return resolve(event);
};

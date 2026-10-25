import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { error } from "@sveltejs/kit";
import { TOOLKIT_LOGO_ORIGIN } from "$lib/links";

const LOGO_MAX_AGE_SECONDS = 2_592_000;

const LOGO_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

const TOOLKIT_SLUG = /^[a-z0-9_-]+$/i;

const NOT_FOUND = 404;

const BAD_GATEWAY = 502;

export const config: Config = { isr: { expiration: LOGO_MAX_AGE_SECONDS, allowQuery: [] } };

export const GET: RequestHandler = async ({ params }) => {
  if (!TOOLKIT_SLUG.test(params.slug)) error(NOT_FOUND);

  const response = await fetch(`${TOOLKIT_LOGO_ORIGIN}/${params.slug}?v=2`);
  if (response.status === NOT_FOUND) error(NOT_FOUND);
  if (!response.ok) error(BAD_GATEWAY);

  return new Response(response.body, {
    headers: {
      "cache-control": `public, max-age=${LOGO_MAX_AGE_SECONDS}, immutable`,
      "content-security-policy": LOGO_CSP,
      "content-type": response.headers.get("content-type") ?? "image/svg+xml",
      "x-content-type-options": "nosniff",
    },
  });
};

import type { RequestHandler } from "./$types";
import { ROBOTS_TXT } from "$lib/robots";

export const prerender = true;

export const GET: RequestHandler = () =>
  new Response(ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } });

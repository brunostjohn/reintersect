import type { RequestHandler } from "./$types";
import { json } from "@sveltejs/kit";
import { readAppSession } from "$lib/server/app-session";
import { env } from "$env/dynamic/private";

const API_ORIGIN = "https://api.reintersect.com";

export const GET: RequestHandler = async ({ request }) => {
  const app = await readAppSession({
    cookieHeader: request.headers.get("cookie"),
    apiOrigin: env.STACK_BACKEND_PORT ? `http://127.0.0.1:${env.STACK_BACKEND_PORT}` : API_ORIGIN,
  });

  return json({ app }, { headers: { "cache-control": "private, no-store" } });
};

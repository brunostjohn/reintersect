import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { redirect } from "@sveltejs/kit";
import { signOutViewer } from "$lib/server/connectViewer";
import { runShared } from "$lib/server/runtime";

export const config = { isr: false } satisfies Config;

export const POST: RequestHandler = async ({ cookies, params }) =>
  redirect(
    303,
    await runShared(
      signOutViewer({ cookies, view: { connectionId: params.connectionId, key: params.key } }),
    ),
  );

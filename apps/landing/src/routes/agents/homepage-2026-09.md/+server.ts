import type { RequestHandler } from "./$types";
import { redirect } from "@sveltejs/kit";
import { HOME_PAGE } from "$lib/seo";

export const GET: RequestHandler = () => redirect(301, HOME_PAGE.markdownPath);

import type { RequestHandler } from "./$types";
import { redirect } from "@sveltejs/kit";
import { REINTERSECT_HOME_URL } from "$lib/constants";

export const GET: RequestHandler = () => redirect(307, REINTERSECT_HOME_URL);

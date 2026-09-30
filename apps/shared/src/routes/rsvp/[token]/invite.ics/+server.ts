import type { RequestHandler } from "./$types";
import { rsvpIcsResponse } from "$lib/server/rsvpIcs";
import { runShared } from "$lib/server/runtime";

export const GET: RequestHandler = ({ params }) => runShared(rsvpIcsResponse(params.token));

import { Resend } from "resend";
import { env } from "$env/dynamic/private";
import { browser, building } from "$app/environment";

// stupid hack because resend is not available while building
export const resend = (!building && !browser ? new Resend(env.RESEND_API_KEY) : null)!;
export const AUDIENCE_ID = "3c94431d-de3a-40ea-8559-197ca4850706";

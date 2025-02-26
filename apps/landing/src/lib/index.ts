import { Resend } from "resend";
import { env } from "$env/dynamic/private";

export const resend = new Resend(env.RESEND_API_KEY);
export const AUDIENCE_ID = "3c94431d-de3a-40ea-8559-197ca4850706";

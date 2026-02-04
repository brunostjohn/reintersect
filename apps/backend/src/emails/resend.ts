import { Resend } from "resend";
import { env } from "../env";

export const resend = new Resend(
  process.env.IN_EMAIL_DEV || process.env.AVOID_SST_USE_INFISICAL
    ? (process.env.RESEND_API_KEY ?? "re_22222222222222222222222222222222")
    : env.RESEND_API_KEY,
);

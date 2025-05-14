import { IntercomClient } from "intercom-client";
import { env } from "@/env";

export const intercom = new IntercomClient({ token: env.INTERCOM_API_SECRET });

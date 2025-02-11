import { createAuthClient } from "better-auth/svelte";
import type { Auth } from "@reintersect/backend";
import {
  emailOTPClient,
  organizationClient,
  adminClient,
  inferAdditionalFields,
} from "better-auth/client/plugins";
import { dev } from "$app/environment";

export const auth = createAuthClient({
  baseURL: dev ? "http://localhost:3000" : "https://elysia.vercel.app",
  plugins: [emailOTPClient(), organizationClient(), adminClient(), inferAdditionalFields<Auth>()],
  user: {
    additionalFields: {
      firstName: {
        type: "string",
        required: false,
      },
      lastName: {
        type: "string",
        required: false,
      },
    },
  },
});

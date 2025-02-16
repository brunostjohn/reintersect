import { PostHog } from "posthog-node";
import { env } from "./env";

export const posthog = new PostHog(env.POSTHOG_API_TOKEN, { host: "https://eu.i.posthog.com" });

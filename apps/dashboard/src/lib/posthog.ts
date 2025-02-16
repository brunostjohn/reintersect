import post from "posthog-js";
import { PUBLIC_POSTHOG_API_TOKEN } from "$env/static/public";

export const posthog = post.init(PUBLIC_POSTHOG_API_TOKEN);

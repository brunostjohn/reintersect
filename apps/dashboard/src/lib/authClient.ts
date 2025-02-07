import { createAuthClient } from "better-auth/svelte";
import { dev } from "$app/environment";

export const auth = createAuthClient({
  baseURL: dev ? "http://localhost:3000" : "https://elysia.vercel.app",
});

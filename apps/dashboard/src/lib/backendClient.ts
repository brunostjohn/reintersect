import { treaty } from "@elysiajs/eden";
import type { App } from "@reintersect/backend";
import { dev } from "$app/environment";

export const client = treaty<App>(dev ? "http://localhost:3000" : "https://elysia.vercel.app");

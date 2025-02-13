import { treaty } from "@elysiajs/eden";
import type { App } from "@reintersect/backend";
import { API_URL } from "./constants";

export const client = treaty<App>(API_URL);

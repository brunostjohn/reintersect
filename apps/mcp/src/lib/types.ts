import type { McpServerInstance } from "mcp-use/server";
import type { server } from "@/server";

type extractGeneric<Type> = Type extends McpServerInstance<infer X> ? X : never;
export type HasOAuth = extractGeneric<typeof server>;

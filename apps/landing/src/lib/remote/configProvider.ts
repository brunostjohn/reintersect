import { ConfigProvider } from "effect";
import { env } from "$env/dynamic/private";

export const SvelteKitConfigProvider = ConfigProvider.fromMap(
  new Map(Object.entries(env).map(([key, value]) => [key, value ?? ""])),
);

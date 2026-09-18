import type { McpClientId } from "./types";
import Braces from "@lucide/svelte/icons/braces";
import { Option } from "effect";
import { CLIENT_ICONS, matchClientId } from "./clients";

const parseUrl = Option.liftThrowable((value: string) => new URL(value));

export const httpsLogoUrl = (value: string | null | undefined) =>
  Option.fromNullable(value).pipe(
    Option.flatMap(parseUrl),
    Option.filter((url) => url.protocol === "https:"),
    Option.map((url) => url.href),
    Option.getOrNull,
  );

export const resolveClientId = (name: string, clientName: string | null) =>
  matchClientId(name) ?? matchClientId(clientName ?? "");

export const clientIconFor = (client: McpClientId | undefined) =>
  client === undefined ? Braces : CLIENT_ICONS[client];

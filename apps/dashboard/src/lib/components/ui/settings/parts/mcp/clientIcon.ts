import type { McpClientId } from "./types";
import Braces from "@lucide/svelte/icons/braces";
import { Array, Option } from "effect";
import { MCP_CLIENTS, matchClientId } from "./clients";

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
  Array.findFirst(MCP_CLIENTS, ({ id }) => id === client).pipe(
    Option.map(({ icon }) => icon),
    Option.getOrElse(() => Braces),
  );

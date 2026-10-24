import type { ProactiveReadSource } from "#schema/circleAgentNotepad";
import type { ConnectedToolsSearchActor, PersonalAllowlistEntry } from "./catalogTypes";
import { Array, HashSet, Option, pipe } from "effect";

const COMPOSIO_ALLOWLIST_SOURCES: ReadonlyArray<ProactiveReadSource> = ["composio", "integration"];

const MCP_ALLOWLIST_SOURCES: ReadonlyArray<ProactiveReadSource> = ["mcp"];

const personalAllowlistOf = ({ personalAllowlist }: ConnectedToolsSearchActor) =>
  Option.flatten(Option.fromNullable(personalAllowlist));

const keysFrom =
  (sources: ReadonlyArray<ProactiveReadSource>) =>
  (entries: ReadonlyArray<PersonalAllowlistEntry>) =>
    pipe(
      entries,
      Array.filter(({ source }) => Array.contains(sources, source)),
      Array.map(({ key }) => key.trim()),
    );

export const allowedPersonalToolkits = (actor: ConnectedToolsSearchActor) =>
  Option.map(personalAllowlistOf(actor), (entries) =>
    HashSet.fromIterable(
      Array.map(keysFrom(COMPOSIO_ALLOWLIST_SOURCES)(entries), (key) => key.toLowerCase()),
    ),
  );

export const allowedMcpConnectorIds = (actor: ConnectedToolsSearchActor) =>
  Option.map(personalAllowlistOf(actor), keysFrom(MCP_ALLOWLIST_SOURCES));

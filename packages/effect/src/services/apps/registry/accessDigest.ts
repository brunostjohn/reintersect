import type { McpToolAccess } from "#services/mcp/client/schemas";
import type { AppAccessCategory, AppAccessManifest } from "./types";
import { createHash } from "node:crypto";
import { Array, Option, Order, pipe, Record, Schema } from "effect";

const ActionSchema = Schema.Struct({
  name: Schema.String,
  hints: Schema.Struct({ readOnly: Schema.Boolean, destructive: Schema.Boolean }),
});

export const AppAccessManifestSchema = Schema.Struct({
  scopes: Schema.Array(Schema.String),
  egressHosts: Schema.Array(Schema.String),
  domains: Schema.Array(Schema.String),
  events: Schema.Array(Schema.String),
  mcp: Schema.optional(Schema.Struct({ url: Schema.String })),
  blocks: Schema.Array(Schema.Struct({ type: Schema.String, actions: Schema.Array(ActionSchema) })),
  messageActions: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      context: Schema.optional(Schema.Literal("message", "thread", "conversation")),
    }),
  ),
});

const WIDER_MESSAGE_CONTEXTS = {
  message: [],
  thread: ["thread"],
  conversation: ["thread", "conversation"],
} as const;

const GRANT_CATEGORIES = {
  scope: "scopes",
  egress: "egress_hosts",
  domain: "domains",
  event: "events",
  mcp: "mcp",
  "mcp-tool": "mcp",
  "mcp-destructive": "mcp",
  action: "actions",
  destructive: "actions",
  "message-action": "message_actions",
} as const satisfies Record<string, AppAccessCategory>;

type GrantKind = keyof typeof GRANT_CATEGORIES;

const grant = (kind: GrantKind, value: string) => `${kind}:${value}`;

const actionGrants = (manifest: AppAccessManifest) =>
  Array.flatMap(manifest.blocks, (block) =>
    Array.flatMap(block.actions, ({ name, hints }) => [
      ...(hints.readOnly ? [] : [grant("action", `${block.type}/${name}`)]),
      ...(hints.destructive ? [grant("destructive", `${block.type}/${name}`)] : []),
    ]),
  );

export const appAccessGrants = (
  manifest: AppAccessManifest,
  mcpTools: ReadonlyArray<{ readonly name: string } & McpToolAccess> = [],
) =>
  pipe(
    [
      ...Array.map(manifest.scopes, (scope) => grant("scope", scope)),
      ...Array.map(manifest.egressHosts, (host) => grant("egress", host)),
      ...Array.map(manifest.domains, (domain) => grant("domain", domain)),
      ...Array.map(manifest.events, (event) => grant("event", event)),
      ...(manifest.mcp === undefined
        ? []
        : [
            grant("mcp", manifest.mcp.url),
            ...Array.flatMap(mcpTools, ({ name, readOnly, destructive }) => [
              ...(readOnly ? [] : [grant("mcp-tool", name)]),
              ...(destructive ? [grant("mcp-destructive", name)] : []),
            ]),
          ]),
      ...actionGrants(manifest),
      ...Array.flatMap(manifest.messageActions, ({ id, context = "message" }) => [
        grant("message-action", id),
        ...Array.map(WIDER_MESSAGE_CONTEXTS[context], (level) =>
          grant("message-action", `${id}#${level}`),
        ),
      ]),
    ],
    Array.dedupe,
    Array.sort(Order.string),
  );

export const storedAppAccessGrants = (manifest: unknown) =>
  pipe(
    Schema.decodeUnknownOption(AppAccessManifestSchema)(manifest),
    Option.map(appAccessGrants),
    Option.getOrElse(() => Array.empty<string>()),
  );

export const appAccessDigest = (grants: ReadonlyArray<string>) =>
  createHash("sha256").update(JSON.stringify(grants)).digest("hex");

export const widenedAppAccess = (
  granted: ReadonlyArray<string>,
  requested: ReadonlyArray<string>,
) => Array.difference(requested, granted);

const grantCategory = (value: string) =>
  pipe(
    Record.toEntries(GRANT_CATEGORIES),
    Array.findFirst(([kind]) => value.startsWith(`${kind}:`)),
    Option.map(([, category]): AppAccessCategory => category),
  );

export const appAccessCategories = (grants: ReadonlyArray<string>) =>
  pipe(grants, Array.filterMap(grantCategory), Array.dedupe, Array.sort(Order.string));

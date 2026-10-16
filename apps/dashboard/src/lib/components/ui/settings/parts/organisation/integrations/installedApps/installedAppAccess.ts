import type { AppAccessListing } from "$lib/components/apps/types";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { AppInstallSummarySchema } from "@reintersect/backend/client";
import { Array, Option, Schema, String } from "effect";

interface InstalledAppAccessOptions {
  readonly scopes: ReadonlyArray<string>;
  readonly manifest: unknown;
}

const ACTION_NAME_SEPARATORS = /[._-]+/u;

const isAppScope = Schema.is(AppInstallSummarySchema.fields.scopes.value);

const actionTitleOf = (name: string) => {
  const words = Array.filter(String.split(name, ACTION_NAME_SEPARATORS), String.isNonEmpty);

  return Array.isNonEmptyReadonlyArray(words) ? String.capitalize(Array.join(words, " ")) : name;
};

export const installedAppAccessOf = ({ scopes, manifest }: InstalledAppAccessOptions) =>
  Schema.decodeUnknownOption(ReintersectAppManifestSchema)(manifest).pipe(
    Option.map(
      (decoded): AppAccessListing => ({
        scopes: Array.filter(scopes, isAppScope),
        events: decoded.events,
        egressHosts: decoded.egressHosts,
        domains: Array.map(decoded.domains, (domain) => ({ domain })),
        mcpUrl: decoded.mcp?.url ?? null,
        blocks: Array.map(decoded.blocks, ({ type, title, insertable }) => ({
          type,
          title,
          insertable,
        })),
        actions: Array.flatMap(decoded.blocks, (block) =>
          Array.map(block.actions, ({ name, description, hints, agent }) => ({
            blockType: block.type,
            name,
            title: actionTitleOf(name),
            description: description ?? null,
            readOnly: hints.readOnly,
            destructive: hints.destructive,
            agent,
          })),
        ),
        references: Array.map(decoded.references, ({ kind, title }) => ({ kind, title })),
        messageActions: Array.map(decoded.messageActions, ({ id, label, context }) => ({
          id,
          label,
          context: context ?? "message",
        })),
      }),
    ),
  );

import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/types.ts";
import type { IntegrationCommandHost } from "./types.ts";
import Blocks from "@lucide/svelte/icons/blocks";
import { Array } from "effect";
import { integrationAppDetail } from "./items.ts";

const commandTitle = (name: string) => `/${name}`;

export const integrationCommandItems = (host: IntegrationCommandHost | undefined) => {
  if (host === undefined) return [];

  const named = Array.filter(host.apps, ({ commands }) => commands.length > 0).length > 1;

  return Array.flatMap(host.apps, (app) =>
    Array.map(
      app.commands,
      (command): SlashMenuItem => ({
        key: `integration-command:${app.installId}:${command.name}`,
        title: commandTitle(command.name),
        description: command.description,
        detail: named ? integrationAppDetail(app) : undefined,
        kind: "command",
        alias: [command.name, app.slug, app.name],
        icon: Blocks,
        iconUrl: app.iconUrl,
        iconSrcset: app.iconSrcset,
        commandOptions: Array.map(command.options, ({ name, required }) => ({ name, required })),
        command: ({ editor, range }) => {
          editor.chain().focus().deleteRange(range).run();
          host.choose({ app, command });
        },
      }),
    ),
  );
};

export const withExactCommandFirst = (items: ReadonlyArray<SlashMenuItem>, query: string) => {
  const exact = commandTitle(query.trim().toLowerCase());
  const [rest, matches] = Array.partition(
    items,
    (item) => item.commandOptions !== undefined && item.title === exact,
  );

  return [...matches, ...rest];
};

import type { ToolSet } from "ai";
import type { IntegrationActionToolOptions } from "./actionTools";
import type { insertAgentBlock } from "./insertBlock";
import type { IntegrationInsertToolOptions } from "./insertTools";
import type { invokeIntegrationAction } from "./invokeAction";
import type { IntegrationInsertHost, IntegrationToolMode, IntegrationTurnUser } from "./types";
import { Array, Effect, Option, Record } from "effect";
import { requireToolApproval } from "#ai/approvals/index";
import { actionNeedsApproval, describeActionApproval, integrationActionTool } from "./actionTools";
import { loadAgentApps } from "./apps";
import { describeInsertApproval, integrationInsertTool } from "./insertTools";
import { actionToolKey, insertToolKey } from "./toolKeys";

type IntegrationToolEntry = readonly [string, ToolSet[string]];

type BlockToolServices =
  | Effect.Effect.Context<ReturnType<typeof invokeIntegrationAction>>
  | Effect.Effect.Context<ReturnType<typeof insertAgentBlock>>;

interface ActionEntryOptions extends IntegrationActionToolOptions {
  readonly mode: IntegrationToolMode;
}

const actionEntry = ({
  mode,
  ...options
}: ActionEntryOptions): Option.Option<IntegrationToolEntry> => {
  const gated = actionNeedsApproval(options);

  if (!options.action.agent || (gated && mode === "unattended")) return Option.none();

  const key = actionToolKey({
    slug: options.app.slug,
    blockType: options.block.type,
    action: options.action.name,
    dev: !options.app.trusted,
  });
  const executable = integrationActionTool(options);

  if (!gated) return Option.some([key, executable]);

  return Option.some([
    key,
    requireToolApproval({ tool: executable, describe: describeActionApproval(options) }),
  ]);
};

interface InsertEntryOptions extends IntegrationInsertToolOptions {
  readonly mode: IntegrationToolMode;
}

const insertEntry = ({
  mode,
  ...options
}: InsertEntryOptions): Option.Option<IntegrationToolEntry> => {
  const gated = !options.app.trusted;

  if (!options.block.insertable || (gated && mode === "unattended")) return Option.none();

  const key = insertToolKey({
    slug: options.app.slug,
    blockType: options.block.type,
    dev: !options.app.trusted,
  });
  const executable = integrationInsertTool(options);

  if (!gated) return Option.some([key, executable]);

  return Option.some([
    key,
    requireToolApproval({ tool: executable, describe: describeInsertApproval(options) }),
  ]);
};

export interface IntegrationBlockToolsOptions {
  readonly user: IntegrationTurnUser;
  readonly mode: IntegrationToolMode;
  readonly insertHost: IntegrationInsertHost;
}

export const loadIntegrationBlockTools = Effect.fn("ai.integrations.blockTools")(function* ({
  user,
  mode,
  insertHost,
}: IntegrationBlockToolsOptions) {
  const runtime = yield* Effect.runtime<BlockToolServices>();

  const apps = yield* loadAgentApps(user);
  const actions = Array.flatMap(apps, (app) =>
    Array.flatMap(app.blocks, (block) =>
      Array.filterMap(block.actions, (action) =>
        actionEntry({ app, block, action, user, runtime, mode }),
      ),
    ),
  );
  const inserts = Array.flatMap(apps, (app) =>
    Array.filterMap(app.blocks, (block) =>
      insertEntry({ app, block, host: insertHost, user, runtime, mode }),
    ),
  );

  return Record.fromEntries(
    Array.dedupeWith<IntegrationToolEntry>(
      [...inserts, ...actions],
      ([left], [right]) => left === right,
    ),
  );
});

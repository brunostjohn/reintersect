import type { IntegrationBlockSource } from "@reintersect/database/generatedClient";
import type { IntegrationBlockInstall, IntegrationBlockJsonObject } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { AppInteractiveDeliveries } from "#services/apps/delivery/interactive";
import { currentDate, staleAfterFrom } from "./clock";
import { IntegrationBlockInstallNotFoundError, IntegrationBlockTypeUnknownError } from "./errors";
import { loadBlockInstall, requireBlockDefinition } from "./manifest";
import { prepareBlockRender } from "./render";
import { createBlockRow } from "./store";
import { assertBlockProps, assertBlockState } from "./values";

export const assetOwnerOf = (install: IntegrationBlockInstall, creator: Option.Option<string>) =>
  creator.pipe(
    Option.orElse(() => Option.fromNullable(install.installedByMemberId)),
    Option.orElse(() => Option.fromNullable(install.app.ownerMemberId)),
  );

export interface InsertIntegrationBlockOptions {
  readonly organizationId: string;
  readonly installId: string;
  readonly blockType: string;
  readonly props: IntegrationBlockJsonObject;
  readonly teamId: string | null;
  readonly target: { readonly conversationId?: string; readonly circleId?: string };
  readonly creatorMemberId: Option.Option<string>;
  readonly insertSource: IntegrationBlockSource;
  readonly requireInsertable: boolean;
}

export const insertIntegrationBlock = Effect.fn("integrationBlocks.insert")(function* ({
  organizationId,
  installId,
  blockType,
  props,
  teamId,
  target,
  creatorMemberId,
  insertSource,
  requireInsertable,
}: InsertIntegrationBlockOptions) {
  const db = yield* PrismaService;
  const deliveries = yield* AppInteractiveDeliveries;

  const install = yield* loadBlockInstall(installId);
  const foreignDevInstall =
    install.kind === "DevMember" &&
    Option.exists(creatorMemberId, (memberId) => memberId !== install.memberId);

  if (install.organizationId !== organizationId || foreignDevInstall) {
    return yield* new IntegrationBlockInstallNotFoundError({ installId });
  }

  const definition = yield* requireBlockDefinition({
    appId: install.appId,
    manifest: install.version.manifest,
    blockType,
  });

  if (requireInsertable && !definition.insertable) {
    return yield* new IntegrationBlockTypeUnknownError({ appId: install.appId, blockType });
  }

  yield* assertBlockProps(definition, props);

  const { result } = yield* deliveries.blockInsert({
    installId,
    actorMemberId: Option.getOrUndefined(creatorMemberId),
    data: { type: blockType, props, target },
  });

  yield* assertBlockState(definition, result.state);

  const id = yield* Effect.sync(createId);
  const prepared = yield* prepareBlockRender({
    blockId: id,
    organizationId: install.organizationId,
    definition,
    rendered: result,
    creatorMemberId,
    assetOwnerMemberId: assetOwnerOf(install, creatorMemberId),
  });
  const now = yield* currentDate;

  yield* db.$transaction(
    createBlockRow({
      id,
      install,
      blockType,
      teamId,
      props,
      state: result.state,
      prepared,
      reopenable: definition.reopenable,
      staleAfter: staleAfterFrom(now, definition),
      createdByMemberId: creatorMemberId,
      insertSource,
      now,
    }),
  );

  return {
    id,
    appId: install.appId,
    installId,
    blockType,
    title: definition.title,
    summary: prepared.summary,
    revision: 0,
    tree: prepared.tree,
  };
});

import type {
  IntegrationBlockAudience,
  IntegrationBlockDefinition,
  IntegrationBlockRendered,
  IntegrationBlockSplitSlot,
  IntegrationBlockTree,
  IntegrationBlockUiService,
  PrepareRenderOptions,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Context, Effect, HashMap, Match, Option, Record } from "effect";
import { IntegrationBlockAssetStore } from "./assets";
import { splitAudiences } from "./audience";
import { jsonBytes } from "./clock";
import { INTEGRATION_BLOCK_IMAGE_CONCURRENCY } from "./constants";
import { IntegrationBlockRenderInvalidError } from "./errors";
import {
  blockImageAssetIds,
  blockImageUrls,
  type IntegrationBlockImageSize,
  rewriteBlockImages,
  withBlockImageSizes,
} from "./images";
import { actionArgsIssues } from "./values";

export class IntegrationBlockUi extends Context.Tag("@reintersect/effect/IntegrationBlockUi")<
  IntegrationBlockUi,
  IntegrationBlockUiService
>() {}

const invalidAction = (
  reason: "missingAction" | "unknownAction" | "actionArgsTooLarge" | "actionArgsInvalid",
  ref: string,
  message: string,
) => new IntegrationBlockRenderInvalidError({ reason, path: ["actions", ref], message });

interface ActionRowsOptions {
  readonly refs: ReadonlyArray<string>;
  readonly rendered: IntegrationBlockRendered;
  readonly definition: IntegrationBlockDefinition;
  readonly maxArgsBytes: number;
}

const actionRows = ({ refs, rendered, definition, maxArgsBytes }: ActionRowsOptions) =>
  Effect.forEach(refs, (ref) =>
    Effect.gen(function* () {
      const action = yield* Option.match(Record.get(rendered.actions, ref), {
        onNone: () => Effect.fail(invalidAction("missingAction", ref, `${ref} has no action`)),
        onSome: Effect.succeed,
      });
      const args = action.args ?? {};

      const declared = yield* Option.match(
        Array.findFirst(definition.actions, ({ name }) => name === action.name),
        {
          onNone: () =>
            Effect.fail(
              invalidAction("unknownAction", ref, `${action.name} is not a block action`),
            ),
          onSome: Effect.succeed,
        },
      );
      if (jsonBytes(args) > maxArgsBytes) {
        return yield* invalidAction(
          "actionArgsTooLarge",
          ref,
          `Action args can be at most ${maxArgsBytes} bytes`,
        );
      }

      yield* Option.match(Array.head(actionArgsIssues(declared, args)), {
        onNone: () => Effect.void,
        onSome: ({ message }) =>
          Effect.fail(invalidAction("actionArgsInvalid", ref, `${action.name} args: ${message}`)),
      });

      return { ref, name: action.name, args };
    }),
  );

interface RehostOptions {
  readonly tree: IntegrationBlockTree;
  readonly blockId: string;
  readonly organizationId: string;
  readonly ownerMemberId: Option.Option<string>;
}

const storedImageSizes = Effect.fn("integrationBlocks.storedImageSizes")(function* (
  assetIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(assetIds))
    return HashMap.empty<string, IntegrationBlockImageSize>();

  const uploads = yield* db.fileUpload.findMany({
    where: { id: { in: [...assetIds] }, uploadLocation: "IntegrationBlock" },
    select: { id: true, width: true, height: true },
  });

  return HashMap.fromIterable(
    Array.filterMap(uploads, ({ id, width, height }) =>
      width !== null && height !== null && width > 0 && height > 0
        ? Option.some([id, { width, height }] as const)
        : Option.none(),
    ),
  );
});

const rehostImages = Effect.fn("integrationBlocks.rehostImages")(function* ({
  tree,
  blockId,
  organizationId,
  ownerMemberId,
}: RehostOptions) {
  const store = yield* IntegrationBlockAssetStore;

  const urls = blockImageUrls(tree);
  const stored = yield* Option.match(ownerMemberId, {
    onNone: () => Effect.succeed(Array.map(urls, (url) => [url, Option.none<string>()] as const)),
    onSome: (owner) =>
      Effect.forEach(
        urls,
        (url) =>
          store
            .store({ blockId, organizationId, ownerMemberId: owner, url })
            .pipe(Effect.map((assetId) => [url, assetId] as const)),
        { concurrency: INTEGRATION_BLOCK_IMAGE_CONCURRENCY },
      ),
  });

  yield* Effect.annotateCurrentSpan({ images: urls.length });

  const rehosted = rewriteBlockImages(tree, HashMap.fromIterable(stored));
  const sizes = yield* storedImageSizes(blockImageAssetIds(rehosted));

  return withBlockImageSizes(rehosted, sizes);
});

interface SlotRowOptions {
  readonly slot: IntegrationBlockSplitSlot;
  readonly creatorMemberId: Option.Option<string>;
  readonly orgMemberIds: ReadonlyArray<string>;
}

const slotAudience = ({ slot, creatorMemberId, orgMemberIds }: SlotRowOptions) =>
  Match.value<IntegrationBlockAudience>(slot.audience).pipe(
    Match.when({ kind: "creator" }, () =>
      Option.match(creatorMemberId, {
        onNone: () => ({ kind: "Admins" as const, creatorMemberId: null, memberIds: [] }),
        onSome: (memberId) => ({
          kind: "Creator" as const,
          creatorMemberId: memberId,
          memberIds: [],
        }),
      }),
    ),
    Match.when({ kind: "members" }, ({ memberIds }) => ({
      kind: "Members" as const,
      creatorMemberId: null,
      memberIds: Array.intersection(Array.dedupe(memberIds), orgMemberIds),
    })),
    Match.orElse(() => ({ kind: "Admins" as const, creatorMemberId: null, memberIds: [] })),
  );

const audienceMemberIds = (slots: ReadonlyArray<IntegrationBlockSplitSlot>) =>
  Array.dedupe(
    Array.flatMap(slots, ({ audience }) => (audience.kind === "members" ? audience.memberIds : [])),
  );

const orgMembers = Effect.fn("integrationBlocks.orgMembers")(function* (
  organizationId: string,
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(memberIds)) return [];

  const members = yield* db.member.findMany({
    where: { id: { in: [...memberIds] }, organizationId },
    select: { id: true },
  });

  return Array.map(members, ({ id }) => id);
});

export const prepareBlockRender = Effect.fn("integrationBlocks.prepareRender")(function* ({
  blockId,
  organizationId,
  definition,
  rendered,
  creatorMemberId,
  assetOwnerMemberId,
}: PrepareRenderOptions) {
  const ui = yield* IntegrationBlockUi;

  const validated = yield* ui.validate(rendered.tree, { stored: false });
  const actionRefs = yield* actionRows({
    refs: ui.actionRefs(validated),
    rendered,
    definition,
    maxArgsBytes: ui.actionArgsMaxBytes,
  });
  const rehosted = yield* rehostImages({
    tree: validated,
    blockId,
    organizationId,
    ownerMemberId: assetOwnerMemberId,
  });
  const split = splitAudiences(rehosted);
  const tree = yield* ui.validate(split.tree, { stored: true });
  const orgMemberIds = yield* orgMembers(organizationId, audienceMemberIds(split.slots));

  return {
    tree,
    treeText: ui.text(tree),
    summary: tree.attrs.summary,
    actionRefs,
    slots: Array.map(split.slots, (slot) => ({
      slot: slot.slot,
      tree: slot.tree,
      treeText: ui.text(slot.tree),
      ...slotAudience({ slot, creatorMemberId, orgMemberIds }),
    })),
  };
});

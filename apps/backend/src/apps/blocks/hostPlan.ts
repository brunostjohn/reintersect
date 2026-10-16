import type { IntegrationBlockSource } from "@reintersect/database/generatedClient";
import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { SessionCtx } from "@reintersect/zero/helpers";
import { Array, HashMap, HashSet, Match, Option } from "effect";

export interface HostColumns {
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly commentId: string | null;
  readonly messageId: string | null;
}

export interface BlockRow extends HostColumns {
  readonly id: string;
  readonly invocationId: string | null;
  readonly appId: string;
  readonly installId: string;
  readonly organizationId: string;
  readonly blockType: string;
  readonly tree: ReadonlyJSONValue;
  readonly treeText: string;
  readonly summary: string;
  readonly catalogVersion: number;
  readonly reopenable: boolean;
  readonly removedAt: number | null;
  readonly createdByMemberId: string | null;
  readonly insertSource: IntegrationBlockSource;
  readonly revision: number;
}

type Decision =
  | { readonly kind: "keep" | "claim"; readonly row: BlockRow }
  | { readonly kind: "clone"; readonly source: BlockRow }
  | { readonly kind: "reject" };

interface PlanHostBlocksOptions<Row extends BlockRow> {
  readonly atoms: ReadonlyArray<IntegrationBlockAttrs>;
  readonly rows: ReadonlyArray<Row>;
  readonly attached: ReadonlyArray<Row>;
  readonly accessibleIds: HashSet.HashSet<string>;
  readonly columns: HostColumns;
  readonly ctx: SessionCtx;
}

const attachedHere = (row: BlockRow, columns: HostColumns) =>
  row.removedAt === null &&
  row.postId === columns.postId &&
  row.commentId === columns.commentId &&
  row.messageId === columns.messageId;

const unattached = (row: BlockRow) =>
  row.postId === null &&
  row.commentId === null &&
  row.messageId === null &&
  row.invocationId === null;

const ownPending = (row: BlockRow, ctx: SessionCtx) =>
  unattached(row) && row.removedAt === null && row.createdByMemberId === ctx.memberId;

interface DecideOptions {
  readonly row: BlockRow;
  readonly first: boolean;
  readonly columns: HostColumns;
  readonly accessibleIds: HashSet.HashSet<string>;
  readonly ctx: SessionCtx;
}

const decide = ({ row, first, columns, accessibleIds, ctx }: DecideOptions): Decision =>
  Match.value(row).pipe(
    Match.when(
      () => row.organizationId !== ctx.orgId,
      () => ({ kind: "reject" as const }),
    ),
    Match.when(
      () => first && attachedHere(row, columns),
      () => ({ kind: "keep" as const, row }),
    ),
    Match.when(
      () => first && ownPending(row, ctx) && row.teamId === columns.teamId,
      () => ({ kind: "claim" as const, row }),
    ),
    Match.when(
      () => HashSet.has(accessibleIds, row.id) || ownPending(row, ctx),
      () => ({ kind: "clone" as const, source: row }),
    ),
    Match.orElse(() => ({ kind: "reject" as const })),
  );

const placedRow = (decision: Decision) =>
  decision.kind === "keep" || decision.kind === "claim" ? Option.some(decision.row) : Option.none();

export const planHostBlocks = <Row extends BlockRow>({
  atoms,
  rows,
  attached,
  accessibleIds,
  columns,
  ctx,
}: PlanHostBlocksOptions<Row>) => {
  const rowsById = HashMap.fromIterable(Array.map(rows, (row) => [row.id, row] as const));
  const { decisions } = Array.reduce(
    atoms,
    { decisions: Array.empty<Decision>(), seen: HashSet.empty<string>() },
    ({ decisions: decided, seen }, atom) => ({
      decisions: [
        ...decided,
        Option.match(HashMap.get(rowsById, atom.blockId), {
          onNone: (): Decision => ({ kind: "reject" }),
          onSome: (row) =>
            decide({ row, first: !HashSet.has(seen, atom.blockId), columns, accessibleIds, ctx }),
        }),
      ],
      seen: HashSet.add(seen, atom.blockId),
    }),
  );
  const placedIds = HashSet.fromIterable(
    Array.map(Array.filterMap(decisions, placedRow), ({ id }) => id),
  );

  return {
    rejected: Array.findFirst(decisions, ({ kind }) => kind === "reject"),
    claimed: Array.filterMap(decisions, (decision) =>
      decision.kind === "claim" ? Option.some(decision.row) : Option.none(),
    ),
    clones: Array.filterMap(decisions, (decision) =>
      decision.kind === "clone" ? Option.some(decision.source) : Option.none(),
    ),
    removed: Array.filter(attached, ({ id }) => !HashSet.has(placedIds, id)),
    attrsFor: (cloneIds: ReadonlyArray<string>) =>
      Array.reduce(
        Array.zip(atoms, decisions),
        { attrs: Array.empty<IntegrationBlockAttrs>(), clone: 0 },
        ({ attrs, clone }, [atom, decision]) =>
          Match.value(decision).pipe(
            Match.when({ kind: "clone" }, ({ source }) => ({
              attrs: [
                ...attrs,
                {
                  ...atom,
                  blockId: cloneIds[clone] ?? atom.blockId,
                  appId: source.appId,
                  blockType: source.blockType,
                  summary: source.summary,
                },
              ],
              clone: clone + 1,
            })),
            Match.orElse(() => ({
              attrs: [
                ...attrs,
                Option.match(placedRow(decision), {
                  onNone: () => atom,
                  onSome: (row) => ({ ...atom, appId: row.appId, blockType: row.blockType }),
                }),
              ],
              clone,
            })),
          ),
      ).attrs,
    normalized: Array.some(Array.zip(atoms, decisions), ([atom, decision]) =>
      Option.exists(
        placedRow(decision),
        (row) => row.appId !== atom.appId || row.blockType !== atom.blockType,
      ),
    ),
  };
};

export interface PlacedInstall {
  readonly id: string;
  readonly kind: "Workspace" | "DevMember";
  readonly memberId: string | null;
}

export const placementReaches =
  (hostMemberIds: HashSet.HashSet<string>) =>
  ({ kind, memberId }: PlacedInstall) =>
    kind === "Workspace" ||
    Option.exists(Option.fromNullable(memberId), (developer) =>
      HashSet.has(hostMemberIds, developer),
    );

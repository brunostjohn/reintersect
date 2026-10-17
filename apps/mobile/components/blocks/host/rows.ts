import type {
  IntegrationBlockRow,
  IntegrationBlockTally,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type {
  IntegrationBlockMirrorResult,
  IntegrationBlockTalliesResult,
} from "@reintersect/zero";
import type { OriginBlockSource, TallyRows, ViewerValueRows } from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  integrationBlockAppFields,
  integrationBlockMirrorRow,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, pipe, Schema } from "effect";
import { wrapApollo } from "@/lib/apolloCdn";

const ADMIN_ROLES: ReadonlyArray<string> = ["owner", "admin"];

const decodeViewerValue = Schema.decodeUnknownOption(
  Schema.Union(Schema.Array(Schema.String), Schema.String, Schema.Boolean),
);

const decodeVoterIds = Schema.decodeUnknownOption(Schema.Array(Schema.String));

interface VoterMember {
  readonly id: string;
  readonly user?: {
    readonly firstName?: string | null;
    readonly lastName?: string | null;
    readonly name?: string | null;
    readonly image?: string | null;
  } | null;
}

interface CircleRole {
  readonly teamId: string | null;
  readonly role: string;
}

interface ReopenAuthority {
  readonly memberId: string;
  readonly workspaceAdmin: boolean;
  readonly circles: ReadonlyArray<CircleRole>;
}

export const voterOf = (member: VoterMember): IntegrationBlockVoter => ({
  memberId: member.id,
  name: userDisplayName(member.user, "") || undefined,
  imageUrl: wrapApollo(member.user?.image),
});

const administers = ({ workspaceAdmin, circles }: ReopenAuthority, teamId: string | null) =>
  workspaceAdmin ||
  Array.some(
    circles,
    (membership) => membership.teamId === teamId && Array.contains(ADMIN_ROLES, membership.role),
  );

export const originBlockRow = (
  row: OriginBlockSource,
  authority: ReopenAuthority,
): IntegrationBlockRow => ({
  id: row.id,
  revision: row.revision,
  final: row.final,
  tree: row.tree,
  summary: row.summary,
  reopenable: row.reopenable,
  canReopen: row.createdByMemberId === authority.memberId || administers(authority, row.teamId),
  audienceSlots: Array.map(row.audienceSlots, ({ slot, tree }) => ({ slot, tree })),
  staleAfter: row.staleAfter ?? null,
  developerMemberId:
    row.install?.kind === "DevMember" ? (row.install.memberId ?? undefined) : undefined,
  ...integrationBlockAppFields(row, {
    iconUrl: wrapApollo(row.app?.iconAssetId),
    iconTransformedAt: row.app?.iconTransformedAt,
  }),
});

export const mirrorBlockRow = (mirror: NonNullable<IntegrationBlockMirrorResult>) =>
  integrationBlockMirrorRow(mirror, wrapApollo(mirror.appIconKey));

export const viewerValuesOf = (rows: ViewerValueRows): ReadonlyArray<IntegrationBlockViewerValue> =>
  Array.map(rows, (row) => ({
    input: row.input,
    value: Option.getOrNull(decodeViewerValue(row.value)),
  }));

const voterIdsOfRow = (row: IntegrationBlockTalliesResult[number]) =>
  Option.getOrElse(decodeVoterIds(row.voters), () => []);

export const voterIdsOf = (rows: TallyRows) => Array.dedupe(Array.flatMap(rows, voterIdsOfRow));

export const talliesOf = (
  rows: TallyRows,
  members: ReadonlyArray<VoterMember>,
): ReadonlyArray<IntegrationBlockTally> =>
  Array.map(rows, (row) => ({
    input: row.input,
    value: row.value,
    count: row.count,
    voters: Array.map(voterIdsOfRow(row), (memberId) =>
      pipe(
        Array.findFirst(members, (member) => member.id === memberId),
        Option.match({
          onNone: () => ({ memberId, name: undefined, imageUrl: undefined }),
          onSome: voterOf,
        }),
      ),
    ),
  }));

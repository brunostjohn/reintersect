import type {
  IntegrationBlockRow,
  IntegrationBlockTally,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import type { IntegrationBlockMirrorResult } from "@reintersect/zero";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  integrationBlockAppFields,
  integrationBlockInactiveReason,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option, Schema } from "effect";
import { appIconSources } from "$lib/components/apps/appIcon";
import { wrapApollo } from "$lib/utils";

const decodeViewerValue = Schema.decodeUnknownOption(
  Schema.Union(Schema.Array(Schema.String), Schema.String, Schema.Boolean),
);

const decodeVoterIds = Schema.decodeUnknownOption(Schema.Array(Schema.String));

export interface AudienceSlotSource {
  readonly id: string;
  readonly slot: string;
  readonly tree: unknown;
  readonly updatedAt: number;
}

export interface BlockInstallSource {
  readonly kind: string;
  readonly memberId: string | null;
  readonly status?: string;
}

export interface BlockAppSource {
  readonly name: string;
  readonly system: boolean;
  readonly iconAssetId?: string | null;
  readonly iconTransformedAt?: number | null;
  readonly archivedAt?: number | null;
}

export interface BlockRowSource {
  readonly id: string;
  readonly revision: number;
  readonly final: boolean;
  readonly tree: unknown;
  readonly summary: string;
  readonly reopenable: boolean;
  readonly teamId: string | null;
  readonly createdByMemberId: string | null;
  readonly staleAfter: number | null;
  readonly updatedAt: number;
  readonly install?: BlockInstallSource | undefined;
  readonly app?: BlockAppSource | undefined;
  readonly audienceSlots: ReadonlyArray<AudienceSlotSource>;
}

export interface ViewerValueSource {
  readonly input: string;
  readonly value: unknown;
  readonly updatedAt: number;
}

export interface TallySource {
  readonly input: string;
  readonly value: string;
  readonly count: number;
  readonly voters: unknown;
  readonly updatedAt: number;
}

export interface HostedBlockSource extends BlockRowSource {
  readonly viewerValues: ReadonlyArray<ViewerValueSource>;
  readonly tallies: ReadonlyArray<TallySource>;
}

export type HostedMirrorSource = NonNullable<IntegrationBlockMirrorResult>;

export interface HostedIntegrationBlocks {
  readonly blocks: ReadonlyArray<HostedBlockSource>;
  readonly mirrors: ReadonlyArray<HostedMirrorSource>;
}

export interface VoterMember {
  readonly id: string;
  readonly user?: {
    readonly firstName?: string | null;
    readonly lastName?: string | null;
    readonly name?: string | null;
    readonly email?: string | null;
    readonly image?: string | null;
  } | null;
}

export interface HostedBlockRelations {
  readonly integrationBlocks?: ReadonlyArray<HostedBlockSource> | undefined;
  readonly integrationBlockMirrors?: ReadonlyArray<HostedMirrorSource> | undefined;
}

export const hostedIntegrationBlocksOf = ({
  integrationBlocks = [],
  integrationBlockMirrors = [],
}: HostedBlockRelations) => ({ blocks: integrationBlocks, mirrors: integrationBlockMirrors });

export const voterOf = (member: VoterMember): IntegrationBlockVoter => ({
  memberId: member.id,
  name: userDisplayName(member.user, "") || undefined,
  imageUrl: wrapApollo(member.user?.image),
});

export const voterIdsOf = (voters: unknown) => Option.getOrElse(decodeVoterIds(voters), () => []);

export const integrationBlockRowOf = (
  row: BlockRowSource,
  canReopen: boolean,
): IntegrationBlockRow => ({
  id: row.id,
  revision: row.revision,
  final: row.final,
  tree: row.tree,
  summary: row.summary,
  reopenable: row.reopenable,
  canReopen,
  audienceSlots: Array.map(row.audienceSlots, ({ slot, tree }) => ({ slot, tree })),
  staleAfter: row.staleAfter ?? null,
  developerMemberId:
    row.install?.kind === "DevMember" ? (row.install.memberId ?? undefined) : undefined,
  ...integrationBlockAppFields(row, appIconSources(row.app ?? {})),
});

export const viewerValuesOf = (
  rows: ReadonlyArray<ViewerValueSource>,
): ReadonlyArray<IntegrationBlockViewerValue> =>
  Array.map(rows, (row) => ({
    input: row.input,
    value: Option.getOrNull(decodeViewerValue(row.value)),
  }));

export const talliesOf = (
  rows: ReadonlyArray<TallySource>,
  members: ReadonlyArray<VoterMember>,
): ReadonlyArray<IntegrationBlockTally> =>
  Array.map(rows, (row) => ({
    input: row.input,
    value: row.value,
    count: row.count,
    voters: Array.map(voterIdsOf(row.voters), (memberId) =>
      Option.match(
        Array.findFirst(members, (member) => member.id === memberId),
        {
          onNone: () => ({ memberId, name: undefined, imageUrl: undefined }),
          onSome: voterOf,
        },
      ),
    ),
  }));

const versionOf = <T>(rows: ReadonlyArray<T>, keyOf: (row: T) => string) =>
  Array.join(Array.map(rows, keyOf), ",");

const slotVersion = ({ id, updatedAt }: AudienceSlotSource) => `${id}@${updatedAt}`;

const viewerValueVersion = ({ input, updatedAt }: ViewerValueSource) => `${input}@${updatedAt}`;

const tallyVersion = ({ input, value, count, updatedAt }: TallySource) =>
  `${input}:${value}#${count}@${updatedAt}`;

export const sameBlockVersion = (left: BlockRowSource, right: BlockRowSource) =>
  left.id === right.id &&
  left.revision === right.revision &&
  left.updatedAt === right.updatedAt &&
  left.final === right.final &&
  integrationBlockInactiveReason(left) === integrationBlockInactiveReason(right) &&
  versionOf(left.audienceSlots, slotVersion) === versionOf(right.audienceSlots, slotVersion);

export const sameViewerValues = (
  left: ReadonlyArray<ViewerValueSource>,
  right: ReadonlyArray<ViewerValueSource>,
) => versionOf(left, viewerValueVersion) === versionOf(right, viewerValueVersion);

export const sameTallies = (left: ReadonlyArray<TallySource>, right: ReadonlyArray<TallySource>) =>
  versionOf(left, tallyVersion) === versionOf(right, tallyVersion);

export const sameMirrorVersion = (left: HostedMirrorSource, right: HostedMirrorSource) =>
  left.id === right.id && left.revision === right.revision && left.updatedAt === right.updatedAt;

import type {
  IntegrationBlockArgs,
  IntegrationBlockRow,
  IntegrationBlockViewerValue,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import type { IntegrationBlockPreviews } from "./integrationBlockPreviews.svelte";
import type {
  BlockRowSource,
  HostedMirrorSource,
  TallySource,
  ViewerValueSource,
} from "./integrationBlockRows";
import { isIntegrationBlockMirrorId } from "@reintersect/tiptap/isomorphic";
import { fallbackWhenNotFound } from "@reintersect/tiptap-svelte";
import { setIntegrationBlockDataAdapter } from "@reintersect/tiptap-svelte/integrationBlocks";
import { queries } from "@reintersect/zero";
import { Array, Predicate } from "effect";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { useOrgPermissions } from "$lib/hooks";
import { useHostedBlock, useHostedMirror, useSubscribeWhenLive } from "./hostedIntegrationBlocks";
import { integrationBlockMirrorRow } from "./integrationBlockMirrors";
import {
  integrationBlockRowOf,
  sameBlockVersion,
  sameMirrorVersion,
  sameTallies,
  sameViewerValues,
  talliesOf,
  viewerValuesOf,
  voterIdsOf,
  voterOf,
} from "./integrationBlockRows";
import { mapQuery, preferHosted } from "./preferHosted.svelte";

const ADMIN_ROLES = ["owner", "admin"];

export const useIntegrationBlockMirror = (args: () => IntegrationBlockArgs) => {
  const hosted = useHostedMirror(() => args().blockId);
  const subscribed = useSubscribeWhenLive(hosted);

  return preferHosted<HostedMirrorSource | null, IntegrationBlockRow | null>({
    live: useZeroQuery(() =>
      subscribed() ? queries.integrationBlockMirrors.byId({ mirrorId: args().blockId }) : undefined,
    ),
    hosted,
    same: sameMirrorVersion,
    transform: (row) => (row ? integrationBlockMirrorRow(row) : null),
  });
};

export const provideZeroIntegrationBlockData = (previews: IntegrationBlockPreviews) => {
  const z = useZero();
  const permissions = useOrgPermissions();
  const circles = useZeroQuery(() => queries.circles.myCircles());

  const administers = (teamId: string | null | undefined) =>
    permissions.hasRole(ADMIN_ROLES) ||
    Array.some(
      circles.current ?? [],
      (membership) => membership.teamId === teamId && Array.contains(ADMIN_ROLES, membership.role),
    );

  const canReopen = (row: BlockRowSource) =>
    row.createdByMemberId === z.context?.memberId || administers(row.teamId);

  const useOriginBlock = (args: () => IntegrationBlockArgs) => {
    const hosted = useHostedBlock(() => args().blockId);
    const subscribed = useSubscribeWhenLive(hosted);
    const origin = preferHosted<BlockRowSource | null, IntegrationBlockRow | null>({
      live: useZeroQuery(() =>
        subscribed() ? queries.integrationBlocks.byId({ blockId: args().blockId }) : undefined,
      ),
      hosted,
      same: sameBlockVersion,
      transform: (row) => (row ? integrationBlockRowOf(row, canReopen(row)) : null),
    });

    $effect(() => {
      if (Predicate.isNotNullable(origin.current)) previews.settle(args().blockId);
    });

    return fallbackWhenNotFound(
      origin,
      previews.query(() => args().blockId),
    );
  };

  setIntegrationBlockDataAdapter({
    get viewer() {
      return permissions.member ? voterOf(permissions.member) : undefined;
    },
    useBlock: (args) => {
      if (isIntegrationBlockMirrorId(args().blockId)) return useIntegrationBlockMirror(args);

      return useOriginBlock(args);
    },
    useViewerValues: (args) => {
      const block = useHostedBlock(() => args().blockId);
      const subscribed = useSubscribeWhenLive(block);

      return preferHosted<
        ReadonlyArray<ViewerValueSource>,
        ReadonlyArray<IntegrationBlockViewerValue>
      >({
        live: useZeroQuery(() =>
          subscribed()
            ? queries.integrationBlocks.viewerValues({ blockId: args().blockId })
            : undefined,
        ),
        hosted: () => block()?.viewerValues,
        same: sameViewerValues,
        transform: viewerValuesOf,
      });
    },
    useTallies: (args) => {
      const block = useHostedBlock(() => args().blockId);
      const subscribed = useSubscribeWhenLive(block);
      const tallies = preferHosted<ReadonlyArray<TallySource>, ReadonlyArray<TallySource>>({
        live: useZeroQuery(() =>
          subscribed() ? queries.integrationBlocks.tallies({ blockId: args().blockId }) : undefined,
        ),
        hosted: () => block()?.tallies,
        same: sameTallies,
        transform: (rows) => rows,
      });
      const voterIds = $derived(
        Array.dedupe(Array.flatMap(tallies.current ?? [], (row) => voterIdsOf(row.voters))),
      );
      const members = useZeroQuery(() =>
        subscribed() && voterIds.length > 0
          ? queries.people.typersMembers({ typers: voterIds })
          : undefined,
      );

      return mapQuery(tallies, (rows) => talliesOf(rows, members.current ?? []));
    },
  });
};

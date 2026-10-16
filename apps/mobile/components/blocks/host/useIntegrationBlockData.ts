import type { HostedBlock } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { isIntegrationBlockMirrorId } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { useMemo } from "react";
import { useMe } from "@/hooks/useMe";
import { useMyMemberId } from "@/lib/member";
import {
  mirrorBlockRow,
  originBlockRow,
  talliesOf,
  viewerValuesOf,
  voterIdsOf,
  voterOf,
} from "./rows";

export const useIntegrationBlockData = (blockId: string, hosted?: HostedBlock) => {
  const fetched = hosted === undefined;
  const mirror = fetched && isIntegrationBlockMirrorId(blockId);
  const memberId = useMyMemberId();
  const { me, isAdminOrOwner } = useMe();
  const [fetchedOrigin, originDetails] = useQuery(
    fetched && !mirror && queries.integrationBlocks.byId({ blockId }),
  );
  const [mirrored, mirrorDetails] = useQuery(
    mirror && queries.integrationBlockMirrors.byId({ mirrorId: blockId }),
  );
  const [circles] = useQuery(queries.circles.myCircles());
  const [fetchedValues] = useQuery(fetched && queries.integrationBlocks.viewerValues({ blockId }));
  const [fetchedTallies, tallyDetails] = useQuery(
    fetched && queries.integrationBlocks.tallies({ blockId }),
  );
  const origin = hosted ?? fetchedOrigin;
  const values = hosted?.viewerValues ?? fetchedValues;
  const tallyRows = hosted?.tallies ?? fetchedTallies;
  const talliesKnown = !fetched || tallyDetails.type !== "unknown" || (tallyRows?.length ?? 0) > 0;
  const voterIds = useMemo(() => voterIdsOf(tallyRows ?? []), [tallyRows]);
  const [members] = useQuery(
    voterIds.length > 0 && queries.people.typersMembers({ typers: voterIds }),
  );

  const row = useMemo(() => {
    if (mirror) return mirrored ? mirrorBlockRow(mirrored) : undefined;

    return origin
      ? originBlockRow(origin, { memberId, workspaceAdmin: isAdminOrOwner, circles })
      : undefined;
  }, [mirror, mirrored, origin, memberId, isAdminOrOwner, circles]);
  const viewer = useMemo(() => (me ? voterOf(me) : undefined), [me]);
  const viewerValues = useMemo(() => viewerValuesOf(values ?? []), [values]);
  const tallies = useMemo(
    () => (talliesKnown && tallyRows ? talliesOf(tallyRows, members ?? []) : undefined),
    [talliesKnown, tallyRows, members],
  );

  return {
    row,
    viewer,
    viewerValues,
    tallies,
    failed: fetched && (mirror ? mirrorDetails : originDetails).type === "error",
  };
};

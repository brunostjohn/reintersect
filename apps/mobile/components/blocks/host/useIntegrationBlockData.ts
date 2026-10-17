import type { HostedRow } from "./types";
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

const NOT_HOSTED: HostedRow = { block: undefined, mirror: undefined };

export const useIntegrationBlockData = (blockId: string, hosted: HostedRow = NOT_HOSTED) => {
  const mirror = isIntegrationBlockMirrorId(blockId);
  const fetched = (mirror ? hosted.mirror : hosted.block) === undefined;
  const fetchOrigin = fetched && !mirror;
  const memberId = useMyMemberId();
  const { me, isAdminOrOwner } = useMe();
  const [fetchedOrigin, originDetails] = useQuery(
    fetchOrigin && queries.integrationBlocks.byId({ blockId }),
  );
  const [fetchedMirror, mirrorDetails] = useQuery(
    fetched && mirror && queries.integrationBlockMirrors.byId({ mirrorId: blockId }),
  );
  const [circles] = useQuery(queries.circles.myCircles());
  const [fetchedValues] = useQuery(
    fetchOrigin && queries.integrationBlocks.viewerValues({ blockId }),
  );
  const [fetchedTallies, tallyDetails] = useQuery(
    fetchOrigin && queries.integrationBlocks.tallies({ blockId }),
  );
  const origin = hosted.block ?? fetchedOrigin;
  const mirrored = hosted.mirror ?? fetchedMirror;
  const values = hosted.block?.viewerValues ?? fetchedValues;
  const tallyRows = hosted.block?.tallies ?? fetchedTallies;
  const talliesKnown =
    !fetchOrigin || tallyDetails.type !== "unknown" || (tallyRows?.length ?? 0) > 0;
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
    () => (talliesKnown ? talliesOf(tallyRows ?? [], members ?? []) : undefined),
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

import type { QueryResultType } from "@reintersect/database/zero";
import type { ZeroQueryLike } from "@reintersect/tiptap-svelte";
import { callRecapPath } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";

type CallReferenceRow = NonNullable<QueryResultType<typeof queries.calls.reference>>;

type MirrorReferenceRow = NonNullable<QueryResultType<typeof queries.calls.mirrorReference>>;

export type CallOrMirrorReference =
  | { readonly kind: "call"; readonly row: CallReferenceRow }
  | { readonly kind: "mirror"; readonly row: MirrorReferenceRow };

type ReferenceDetails = NonNullable<ZeroQueryLike<unknown>["details"]>;

const CITATION_SOURCE = "citation";

const UNKNOWN: ReferenceDetails = { type: "unknown" };

const COMPLETE: ReferenceDetails = { type: "complete" };

const absentDetails = (
  call: ReferenceDetails | undefined,
  mirror: ReferenceDetails | undefined,
) => {
  if (call?.type === "error") return call;
  if (mirror?.type === "error") return mirror;

  return call?.type === "complete" && mirror?.type === "complete" ? COMPLETE : UNKNOWN;
};

export const useCallOrMirrorReference = (
  id: () => string,
): ZeroQueryLike<CallOrMirrorReference> => {
  const mirrorQuery = useZeroQuery(() => queries.calls.mirrorReference({ mirrorId: id() }));
  const callQuery = useZeroQuery(() => queries.calls.reference({ callId: id() }));

  return {
    get current(): CallOrMirrorReference | undefined {
      if (callQuery.current) return { kind: "call", row: callQuery.current };
      if (mirrorQuery.current) return { kind: "mirror", row: mirrorQuery.current };

      return undefined;
    },
    get details() {
      if (callQuery.current) return callQuery.details;
      if (mirrorQuery.current) return mirrorQuery.details;

      return absentDetails(callQuery.details, mirrorQuery.details);
    },
  };
};

export const mirrorSummaryHref = ({ id, postId, team }: MirrorReferenceRow) =>
  team
    ? callRecapPath({ teamSlug: team.slug, postId, callId: id, source: CITATION_SOURCE })
    : undefined;

import type { Prisma } from "@reintersect/database";
import type { ReintersectPersonReferenceDetails } from "#schema/externalReferences/reintersectDetails";
import type { ReintersectPersonTarget, ResolveReintersectKindOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { REINTERSECT_REFERENCE_LABELS } from "#schema/connectorResources";
import { userDisplayName } from "#utils/userDisplayName";
import { bounded, nonEmpty, presentOr, restrictedDetails } from "./shared";

const PERSON_REFERENCE_SELECT = {
  deactivated: true,
  subtitle: true,
  user: { select: { name: true, firstName: true, lastName: true } },
} satisfies Prisma.MemberSelect;

export const resolvePersonReference = Effect.fn("ReintersectReferences.resolvePerson")(function* ({
  orgId,
  target,
}: ResolveReintersectKindOptions<ReintersectPersonTarget>) {
  const db = yield* PrismaService;

  const member = yield* presentOr(
    db.member.findFirst({
      where: { id: target.identifier, organizationId: orgId },
      select: PERSON_REFERENCE_SELECT,
    }),
    "This person is gone",
  );

  if (member.deactivated) return restrictedDetails(target);

  return {
    provider: "reintersect",
    kind: "person",
    access: "full",
    identifier: target.identifier,
    url: target.url,
    title: bounded(userDisplayName(member.user, REINTERSECT_REFERENCE_LABELS.person)),
    description: null,
    memberId: target.identifier,
    subtitle: Option.getOrNull(Option.map(nonEmpty(member.subtitle), bounded)),
  } satisfies typeof ReintersectPersonReferenceDetails.Type;
});

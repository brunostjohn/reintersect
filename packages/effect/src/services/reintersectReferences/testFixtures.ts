import type { ActivitySession } from "@reintersect/database";
import type { ReintersectReferenceTarget } from "#schema/externalReferences/reintersect";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { ReferenceDocumentText, ReintersectReferences } from "./index";

export const REFERENCE_ORG_ID = "org_1";

export const REFERENCE_SESSION = {
  memberId: "member_2",
  orgId: REFERENCE_ORG_ID,
  userId: "user_2",
} satisfies ActivitySession;

export interface FindFirstQuery {
  readonly where: Record<string, unknown>;
  readonly select: Record<string, unknown>;
}

export interface ResolveReferenceOptions {
  readonly target: ReintersectReferenceTarget;
  readonly prisma: Record<string, unknown>;
  readonly session?: ActivitySession;
}

export const resolveReference = ({ prisma, session, target }: ResolveReferenceOptions) =>
  Effect.flatMap(ReintersectReferences, (references) =>
    references.resolve({
      orgId: REFERENCE_ORG_ID,
      target,
      ...(session === undefined ? {} : { session }),
    }),
  ).pipe(
    Effect.provide(
      ReintersectReferences.Default.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(PrismaService, prisma as never),
            Layer.succeed(ReferenceDocumentText, { titleText: () => "" }),
          ),
        ),
      ),
    ),
    Effect.exit,
  );

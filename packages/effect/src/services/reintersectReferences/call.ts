import type { Prisma } from "@reintersect/database";
import type { ReintersectCallReferenceDetails } from "#schema/externalReferences/reintersectDetails";
import type { ReintersectCallTarget } from "./types";
import { Option } from "effect";
import { REINTERSECT_REFERENCE_LABELS } from "#schema/connectorResources";
import { bounded, nonEmpty } from "./shared";

export const CALL_REFERENCE_SELECT = {
  title: true,
  postId: true,
  teamId: true,
  post: { select: { title: true, aiGeneratedTitle: true } },
} satisfies Prisma.CallSelect;

type CallReferencePayload = Prisma.CallGetPayload<{ select: typeof CALL_REFERENCE_SELECT }>;

export interface CallReferenceRow extends Omit<CallReferencePayload, "postId" | "teamId" | "post"> {
  readonly postId: string;
  readonly teamId: string;
  readonly post: NonNullable<CallReferencePayload["post"]>;
}

export const circleCallReferenceRow = ({ postId, teamId, post, ...row }: CallReferencePayload) =>
  Option.map(
    Option.all({
      postId: Option.fromNullable(postId),
      teamId: Option.fromNullable(teamId),
      post: Option.fromNullable(post),
    }),
    (scope): CallReferenceRow => ({ ...row, ...scope }),
  );

export interface CallReferenceDetailsOptions {
  readonly call: CallReferenceRow;
  readonly target: ReintersectCallTarget;
  readonly titleText: (document: unknown) => string;
}

export const callReferenceDetails = ({ call, target, titleText }: CallReferenceDetailsOptions) =>
  ({
    provider: "reintersect",
    kind: "call",
    access: "full",
    identifier: target.identifier,
    url: target.url,
    title: bounded(
      Option.getOrElse(
        Option.firstSomeOf([
          nonEmpty(call.title),
          nonEmpty(titleText(call.post.title)),
          nonEmpty(call.post.aiGeneratedTitle),
        ]),
        () => REINTERSECT_REFERENCE_LABELS.call,
      ),
    ),
    description: null,
    postId: call.postId,
    circleId: call.teamId,
  }) satisfies typeof ReintersectCallReferenceDetails.Type;

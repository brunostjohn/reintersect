import type { DecisionObjectReference } from "./schemas";
import { Match } from "effect";

interface ProjectDecisionObjectReferenceOptions {
  readonly reference: DecisionObjectReference;
  readonly referenceId: string;
}

export const projectDecisionObjectReference = ({
  reference,
  referenceId,
}: ProjectDecisionObjectReferenceOptions) =>
  Match.value(reference).pipe(
    Match.when({ kind: "circle" }, (circle) => ({
      referenceId,
      kind: circle.kind,
      name: circle.label,
      description: circle.description,
    })),
    Match.when({ kind: "post" }, (post) => ({
      referenceId,
      kind: post.kind,
      title: post.label,
      circleName: post.contextLabel,
      context: post.context,
    })),
    Match.when({ kind: "resource" }, (resource) => ({
      referenceId,
      kind: resource.kind,
      provider: resource.provider,
      objectKind: resource.objectKind,
      title: resource.label,
      state: resource.state,
    })),
    Match.exhaustive,
  );

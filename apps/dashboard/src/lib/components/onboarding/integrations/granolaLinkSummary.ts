import { m } from "@reintersect/copy/messages";
import { GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
import { Array, Option } from "effect";

export interface GranolaSummaryWorkspaceLink {
  readonly externalId: string;
}

export interface GranolaSummaryCircleLink {
  readonly externalId: string;
  readonly teamId: string;
  readonly team?: { readonly name: string } | null;
}

export interface GranolaLinkSummaryOptions {
  readonly workspaceLinks: ReadonlyArray<GranolaSummaryWorkspaceLink>;
  readonly circleLinks: ReadonlyArray<GranolaSummaryCircleLink>;
}

export const granolaLinkSummary = ({ workspaceLinks, circleLinks }: GranolaLinkSummaryOptions) => {
  const workspaceFolderIds = Array.map(workspaceLinks, (link) => link.externalId);

  if (Array.contains(workspaceFolderIds, GRANOLA_WORKSPACE_FOLDER_ID)) {
    return m.onboarding_integration_granola_everything();
  }

  const count = Array.dedupe([
    ...workspaceFolderIds,
    ...Array.map(circleLinks, (link) => link.externalId),
  ]).length;
  const circleIds = Array.dedupe(Array.map(circleLinks, (link) => link.teamId));
  const wholeWorkspace = workspaceFolderIds.length > 0;
  const onlyCircleName = Array.head(circleLinks).pipe(
    Option.flatMapNullable((link) => link.team?.name),
    Option.filter(() => circleIds.length === 1),
  );

  if (count === 0) return m.onboarding_integration_granola_nothing_linked();
  if (wholeWorkspace && circleIds.length > 0) {
    return m.onboarding_integration_granola_workspace_and_circles({
      count,
      circleCount: circleIds.length,
    });
  }
  if (wholeWorkspace) return m.onboarding_integration_granola_workspace({ count });

  return Option.match(onlyCircleName, {
    onSome: (circleName) => m.onboarding_integration_granola_circle({ count, circleName }),
    onNone: () =>
      m.onboarding_integration_granola_circles({ count, circleCount: circleIds.length }),
  });
};

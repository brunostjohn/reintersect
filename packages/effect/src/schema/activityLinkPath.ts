import type { ActivityLinkFocus } from "./activityLink";
import { encodeActivityLinkFocus } from "./activityLink";

export type ActivityLinkOrigin = "push" | "home_brief" | "home_needs_line";

export interface ActivityLinkPathOptions {
  readonly subjectKey: string;
  readonly focus: string | null;
  readonly from: ActivityLinkOrigin;
}

export const activityLinkPath = ({ subjectKey, focus, from }: ActivityLinkPathOptions) => {
  const params = new URLSearchParams({ subject: subjectKey });

  if (focus !== null) params.set("focus", focus);
  params.set("from", from);

  return `/activity?${params.toString()}`;
};

export const encodeActivityLinkFocusOrNull = (focus: ActivityLinkFocus | null | undefined) =>
  focus === null || focus === undefined ? null : encodeActivityLinkFocus(focus);

import { activityLinkPath } from "@reintersect/effect/schema";

export interface PushTargetData {
  readonly redirectUrl?: string;
  readonly activitySubjectKey?: string;
  readonly activityFocus?: string;
}

export const pushTargetUrl = ({
  redirectUrl,
  activitySubjectKey,
  activityFocus,
}: PushTargetData) =>
  activitySubjectKey === undefined || activitySubjectKey === ""
    ? redirectUrl
    : activityLinkPath({
        subjectKey: activitySubjectKey,
        focus: activityFocus ?? null,
        from: "push",
      });

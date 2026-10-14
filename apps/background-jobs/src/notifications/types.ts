export type PromiseActivityStatus = "open" | "done" | "dropped" | "withdrawn";

export interface PromiseActivity {
  readonly ownerMemberId: string;
  readonly text: string;
  readonly dueAt: Date;
  readonly timeZone: string | null;
  readonly status: PromiseActivityStatus;
  readonly redirectUrl: string;
}

export type MoveRequestActivityStatus = "pending" | "approved" | "declined";

export interface MoveRequestActivity {
  readonly approverMemberId: string;
  readonly requesterMemberId: string;
  readonly requesterFirstName: string;
  readonly circleName: string;
  readonly status: MoveRequestActivityStatus;
  readonly redirectUrl: string;
}

export type FollowUpActivityKind = "noReplyBy" | "remindMe";

export type FollowUpActivityStatus = "pending" | "done" | "cancelled";

export type FollowUpActivitySubject =
  | {
      readonly kind: "dm";
      readonly partnerMemberId: string;
      readonly partnerFirstName: string | null;
      readonly messageId: string;
    }
  | {
      readonly kind: "chat";
      readonly circleId: string;
      readonly postId: string | null;
      readonly messageId: string;
    };

export interface FollowUpActivity {
  readonly ownerMemberId: string;
  readonly kind: FollowUpActivityKind;
  readonly subject: FollowUpActivitySubject;
  readonly status: FollowUpActivityStatus;
  readonly text: string;
  readonly redirectUrl: string;
}

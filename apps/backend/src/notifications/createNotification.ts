import type { NotificationType } from "@reintersect/database";
import { runJob } from "@/worker/jobs";

export type ValidNotificationTags = "circles";

export interface CreateNotificationOptions {
  /// returns idx of members to notify
  evaluateMembersToNotify: (() => Promise<string[]> | string[]) | string[];
  actorMemberId?: string;
  primaryAction?: {
    label: string;
    url: string;
  };
  secondaryAction?: {
    label: string;
    url: string;
  };
  tags: ValidNotificationTags[];
  subject?: string;
  body: string;
  redirectUrl?: string;
  data: Record<string, unknown>;
  notificationType: NotificationType;
  avatar?: string;
  digest?: {
    amount: number;
    unit: "minutes" | "hours" | "days";
    digestKey: string;
  };
}

export const createNotificationJob = async ({
  evaluateMembersToNotify,
  actorMemberId,
  primaryAction,
  secondaryAction,
  tags,
  subject,
  body,
  redirectUrl,
  data,
  notificationType,
  avatar,
  digest,
}: CreateNotificationOptions) => {
  const membersToNotify = await (typeof evaluateMembersToNotify === "function"
    ? evaluateMembersToNotify()
    : evaluateMembersToNotify);

  if (digest) {
    await runJob("create-digested-notification", {
      idempotencyKey: `${notificationType}-${subject}-${body}-${redirectUrl}-${avatar}-${digest.digestKey}`,
      payload: {
        memberIds: membersToNotify.filter((memberId) => memberId !== actorMemberId),
        primaryAction,
        secondaryAction,
        tags,
        subject,
        body,
        redirectUrl,
        data,
        notificationType,
        avatar,
        digest,
      },
    });
    return;
  }

  await runJob("create-notification", {
    idempotencyKey: `${notificationType}-${subject}-${body}-${redirectUrl}-${avatar}`,
    payload: {
      memberIds: membersToNotify.filter((memberId) => memberId !== actorMemberId),
      primaryAction,
      secondaryAction,
      tags,
      subject,
      body,
      redirectUrl,
      data,
      notificationType,
      avatar,
    },
  });
};

import type { Notification } from "./types";
import { Prisma } from "@reintersect/database/generatedClient";

export const notificationContentFields = ({
  body,
  subject,
  richSubject,
  richBody,
  avatar,
  redirectUrl,
  data,
  primaryAction,
  secondaryAction,
  tags,
  deleteKeys,
  readKeys,
}: Notification) => ({
  body,
  subject,
  richSubject: richSubject ?? Prisma.DbNull,
  richBody: richBody ?? Prisma.DbNull,
  avatar: avatar ?? null,
  redirectUrl: redirectUrl ?? null,
  deleteKeys,
  readKeys,
  data,
  primaryActionLabel: primaryAction?.label ?? null,
  primaryActionUrl: primaryAction?.url ?? null,
  secondaryActionLabel: secondaryAction?.label ?? null,
  secondaryActionUrl: secondaryAction?.url ?? null,
  tags,
});

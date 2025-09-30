import { newPostNotification, postReplyNotification } from "@/worker/notifications";

export const notifications = [newPostNotification, postReplyNotification] as const;

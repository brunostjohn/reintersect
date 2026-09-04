import { createHash } from "node:crypto";

interface AnalyticsEventIdentityOptions {
  event: string;
  userId: string;
  insertId: string;
}

export const analyticsEventUuid = ({ event, userId, insertId }: AnalyticsEventIdentityOptions) => {
  const hash = createHash("sha256")
    .update(JSON.stringify([event, userId, insertId]))
    .digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

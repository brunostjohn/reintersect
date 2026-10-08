import { captureException } from "@sentry/react-native";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type CachedSubscription = "active" | "past_due" | "trialing";

const key = (kind: "member" | "subscription", userId: string, orgId: string) =>
  `reintersect_offline_${kind}_${userId}_${orgId}`;

const read = (kind: "member" | "subscription", userId: string, orgId: string) => {
  if (Platform.OS === "web") return null;

  try {
    return SecureStore.getItem(key(kind, userId, orgId));
  } catch (error) {
    captureException(error);
    return null;
  }
};

const write = (kind: "member" | "subscription", userId: string, orgId: string, value: string) => {
  if (Platform.OS === "web") return;

  try {
    SecureStore.setItem(key(kind, userId, orgId), value);
  } catch (error) {
    captureException(error);
  }
};

export const readCachedMemberId = (userId: string, orgId: string) =>
  read("member", userId, orgId) || null;

export const cacheMemberId = (userId: string, orgId: string, memberId: string | null) =>
  write("member", userId, orgId, memberId ?? "");

export const readCachedSubscription = (
  userId: string,
  orgId: string,
): CachedSubscription | null => {
  const status = read("subscription", userId, orgId);
  if (status === "active" || status === "past_due") return status;
  if (!status?.startsWith("trialing:")) return null;
  const trialEnd = Number(status.slice("trialing:".length));
  return Number.isFinite(trialEnd) && trialEnd > Date.now() ? "trialing" : null;
};

export const cacheSubscription = (
  userId: string,
  orgId: string,
  status: CachedSubscription | null,
  trialEnd?: Date | number | string | null,
) => {
  if (status !== "trialing") {
    write("subscription", userId, orgId, status ?? "");
    return;
  }
  const expiry = trialEnd instanceof Date ? trialEnd.getTime() : new Date(trialEnd ?? 0).getTime();
  write("subscription", userId, orgId, expiry > Date.now() ? `trialing:${expiry}` : "");
};

export const isOfflineRequestError = (error: unknown) =>
  error instanceof Error &&
  (("status" in error && error.status === 0) ||
    (error instanceof TypeError &&
      /network request failed|failed to fetch|fetch failed/i.test(error.message)));

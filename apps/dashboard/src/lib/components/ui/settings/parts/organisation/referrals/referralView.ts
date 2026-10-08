import type { MutationStatus } from "@tanstack/svelte-query";
import type { ReferralAvailability, ReferralCodeRow, ReferralView } from "./types";
import { m } from "@reintersect/copy/messages";

interface ReferralViewOptions {
  readonly row: ReferralCodeRow | undefined;
  readonly failed: boolean;
  readonly complete: boolean;
  readonly ensure: MutationStatus;
  readonly origin: string;
  readonly now: number;
}

const PROTOCOL = /^https?:\/\//;

const referralUrl = (code: string, origin: string) =>
  new URL(`/auth?${new URLSearchParams({ code })}`, origin).toString();

const availabilityOf = (
  { maxUses, useCount, expiresAt, revokedAt }: ReferralCodeRow,
  now: number,
): ReferralAvailability => {
  if (revokedAt !== null) return "closed";
  if (expiresAt !== null && expiresAt <= now) return "closed";
  if (maxUses !== null && useCount >= maxUses) return "used_up";

  return "open";
};

const rulesOf = (maxUses: number | null) =>
  maxUses === null
    ? m.settings_workspace_referrals_rules_unlimited()
    : m.settings_workspace_referrals_rules({ count: maxUses });

const noteOf = ({ maxUses, useCount }: ReferralCodeRow, availability: ReferralAvailability) => {
  if (availability === "closed") return m.settings_workspace_referrals_closed();
  if (maxUses === null) return null;
  if (availability === "used_up") return m.settings_workspace_referrals_used_up({ total: maxUses });

  return m.settings_workspace_referrals_remaining({
    remaining: maxUses - useCount,
    total: maxUses,
  });
};

export const referralView = ({
  row,
  failed,
  complete,
  ensure,
  origin,
  now,
}: ReferralViewOptions): ReferralView => {
  if (row === undefined && (failed || ensure === "error")) return { status: "failed" };
  if (row === undefined && complete && ensure === "success") return { status: "empty" };
  if (row === undefined) return { status: "loading" };

  const url = referralUrl(row.code, origin);
  const availability = availabilityOf(row, now);

  return {
    status: "ready",
    code: row.code,
    url,
    displayUrl: url.replace(PROTOCOL, ""),
    availability,
    rules: rulesOf(row.maxUses),
    note: noteOf(row, availability),
  };
};

import { describe, expect, it } from "vitest";
import {
  isJoinOfferSnoozed,
  JOIN_OFFER_SNOOZE_STORAGE_KEY,
  snoozeJoinOffer,
} from "$lib/components/onboarding/joinOfferSnooze";

const createStorage = () => {
  const values = new Map<string, string>();

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
};

describe("joinOfferSnooze", () => {
  it("reports a snoozed offer only for the organization it was snoozed for", () => {
    const storage = createStorage();

    snoozeJoinOffer("org_1", storage);

    expect(storage.getItem(JOIN_OFFER_SNOOZE_STORAGE_KEY)).toBe("org_1");
    expect(isJoinOfferSnoozed("org_1", storage)).toBe(true);
    expect(isJoinOfferSnoozed("org_2", storage)).toBe(false);
  });

  it("replaces an earlier snooze with the latest organization", () => {
    const storage = createStorage();

    snoozeJoinOffer("org_1", storage);
    snoozeJoinOffer("org_2", storage);

    expect(isJoinOfferSnoozed("org_1", storage)).toBe(false);
    expect(isJoinOfferSnoozed("org_2", storage)).toBe(true);
  });

  it("reports nothing snoozed before a snooze is recorded", () => {
    expect(isJoinOfferSnoozed("org_1", createStorage())).toBe(false);
  });

  it("stays inert without storage", () => {
    expect(() => snoozeJoinOffer("org_1", undefined)).not.toThrow();
    expect(isJoinOfferSnoozed("org_1", undefined)).toBe(false);
  });
});

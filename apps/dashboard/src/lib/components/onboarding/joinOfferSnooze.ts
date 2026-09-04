export const JOIN_OFFER_SNOOZE_STORAGE_KEY = "reintersect::joinOffer::snoozed";

interface JoinOfferSnoozeStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const defaultStorage = (): JoinOfferSnoozeStorage | undefined =>
  typeof sessionStorage === "undefined" ? undefined : sessionStorage;

export const snoozeJoinOffer = (
  organizationId: string,
  storage: JoinOfferSnoozeStorage | undefined = defaultStorage(),
) => {
  storage?.setItem(JOIN_OFFER_SNOOZE_STORAGE_KEY, organizationId);
};

export const isJoinOfferSnoozed = (
  organizationId: string,
  storage: JoinOfferSnoozeStorage | undefined = defaultStorage(),
) => storage?.getItem(JOIN_OFFER_SNOOZE_STORAGE_KEY) === organizationId;

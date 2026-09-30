import { Array, Option, Order, pipe, Record } from "effect";

const MINUTE_MS = 60_000;

export interface RecapGuest {
  readonly inviteId: string;
  readonly name: string;
  readonly email: string;
  readonly sentAt: number | null;
}

export interface RecapSend {
  readonly key: string;
  readonly names: readonly [string, ...string[]];
  readonly sentAt: number;
}

interface RecapGuestParticipant {
  readonly kind: string;
  readonly inviteId: string | null;
  readonly guestName: string | null;
  readonly firstJoinedAt: number | null;
}

interface RecapGuestInvite {
  readonly id: string;
  readonly email: string;
  readonly cancelledAt: number | null;
  readonly recapSentAt: number | null;
}

interface RecapGuestsOptions {
  readonly participants: readonly RecapGuestParticipant[];
  readonly invites: readonly RecapGuestInvite[];
}

const byName = Order.mapInput(Order.string, ({ name }: RecapGuest) => name.toLowerCase());

export const recapGuests = ({ participants, invites }: RecapGuestsOptions) =>
  pipe(
    invites,
    Array.filter(({ cancelledAt, email }) => cancelledAt === null && email !== ""),
    Array.filterMap((invite) =>
      pipe(
        participants,
        Array.findFirst(
          ({ kind, inviteId, firstJoinedAt }) =>
            kind === "guest" && inviteId === invite.id && firstJoinedAt !== null,
        ),
        Option.map(
          ({ guestName }): RecapGuest => ({
            inviteId: invite.id,
            name: guestName?.trim() || invite.email,
            email: invite.email,
            sentAt: invite.recapSentAt,
          }),
        ),
      ),
    ),
    Array.sort(byName),
  );

export const recapSends = (guests: readonly RecapGuest[]) =>
  pipe(
    guests,
    Array.filterMap(({ name, sentAt }) =>
      sentAt === null ? Option.none() : Option.some({ name, sentAt }),
    ),
    Array.groupBy(({ sentAt }) => String(Math.floor(sentAt / MINUTE_MS))),
    Record.toEntries,
    Array.map(
      ([key, [first, ...rest]]): RecapSend => ({
        key,
        names: [first.name, ...Array.map(rest, ({ name }) => name)],
        sentAt: Math.max(first.sentAt, ...Array.map(rest, ({ sentAt }) => sentAt)),
      }),
    ),
    Array.sort(Order.mapInput(Order.number, ({ sentAt }: RecapSend) => sentAt)),
  );

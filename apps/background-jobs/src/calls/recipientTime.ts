import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { formatCallTime } from "#calls/display";

interface RecipientTimeZoneOptions {
  readonly organizationId: string;
  readonly email: string;
}

export const recipientTimeZone = Effect.fn("calls.recipientTimeZone")(function* ({
  organizationId,
  email,
}: RecipientTimeZoneOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirst({
    where: {
      organizationId,
      deactivated: false,
      user: { email: { equals: email, mode: "insensitive" } },
    },
    select: { timeZone: true },
  });

  return Option.flatMapNullable(Option.fromNullable(member), ({ timeZone }) => timeZone);
});

interface RecipientCallTimeOptions {
  readonly at: Date;
  readonly timeZone: Option.Option<string>;
}

export const recipientCallTime = ({ at, timeZone }: RecipientCallTimeOptions) =>
  Option.match(timeZone, {
    onNone: () => formatCallTime({ at, timeZone: "UTC" }),
    onSome: (zone) => formatCallTime({ at, timeZone: zone, zoneName: "long" }),
  });

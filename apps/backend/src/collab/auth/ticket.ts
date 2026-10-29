import { createHmac } from "node:crypto";
import { constantTimeEquals } from "@reintersect/effect/utils";
import { Duration, Either, pipe, Redacted, Schema } from "effect";
import { STORY_COLLAB_TICKET_TTL } from "#collab/config";
import { StoryTicketInvalidError, type StoryTicketInvalidReason } from "#collab/types";

const TICKET_VERSION = "v1";

const StoryTicketClaimsSchema = Schema.Struct({
  storyId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("s")),
  memberId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("m")),
  organizationId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("o")),
  userId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("u")),
  room: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("r")),
  expiresAt: Schema.propertySignature(Schema.Int).pipe(Schema.fromKey("e")),
  schemaFingerprint: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("f")),
});

export type StoryTicketClaims = typeof StoryTicketClaimsSchema.Type;

const StoryTicketPayloadSchema = Schema.parseJson(StoryTicketClaimsSchema);

interface SignTicketOptions {
  readonly secret: Redacted.Redacted<string>;
  readonly unsigned: string;
}

const signTicket = ({ secret, unsigned }: SignTicketOptions) =>
  createHmac("sha256", Redacted.value(secret)).update(unsigned).digest("base64url");

const invalid = (reason: StoryTicketInvalidReason) => () => new StoryTicketInvalidError({ reason });

export interface MintStoryCollabTicketOptions extends Omit<StoryTicketClaims, "expiresAt"> {
  readonly secret: Redacted.Redacted<string>;
  readonly now: number;
}

export const mintStoryCollabTicket = ({ secret, now, ...claims }: MintStoryCollabTicketOptions) => {
  const expiresAt = now + Duration.toMillis(STORY_COLLAB_TICKET_TTL);
  const json = Schema.encodeSync(StoryTicketPayloadSchema)({ ...claims, expiresAt });
  const unsigned = `${TICKET_VERSION}.${Buffer.from(json).toString("base64url")}`;

  return { token: `${unsigned}.${signTicket({ secret, unsigned })}`, expiresAt };
};

export interface VerifyStoryCollabTicketOptions {
  readonly secret: Redacted.Redacted<string>;
  readonly token: string;
  readonly now: number;
}

export const verifyStoryCollabTicket = ({ secret, token, now }: VerifyStoryCollabTicketOptions) =>
  pipe(
    Either.right(token.split(".")),
    Either.filterOrLeft((segments) => segments.length === 3, invalid("malformed")),
    Either.filterOrLeft(([version]) => version === TICKET_VERSION, invalid("version")),
    Either.filterOrLeft(
      ([version, payload, signature]) =>
        constantTimeEquals(signTicket({ secret, unsigned: `${version}.${payload}` }), signature),
      invalid("signature"),
    ),
    Either.flatMap(([, payload]) =>
      pipe(
        Buffer.from(payload, "base64url").toString("utf8"),
        Schema.decodeUnknownEither(StoryTicketPayloadSchema, { onExcessProperty: "error" }),
        Either.mapLeft(invalid("claims")),
      ),
    ),
    Either.filterOrLeft((claims) => now < claims.expiresAt, invalid("expired")),
  );

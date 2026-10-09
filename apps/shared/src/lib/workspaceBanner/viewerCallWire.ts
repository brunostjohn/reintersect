import { Schema } from "effect";

const WEB_PROTOCOL = /^https?:$/u;

const InAppUrl = Schema.String.pipe(
  Schema.filter((value) => URL.canParse(value) && WEB_PROTOCOL.test(new URL(value).protocol)),
);

export const ViewerSurface = Schema.Literal("recap", "rsvp", "link");

export type ViewerSurface = typeof ViewerSurface.Type;

const ViewerCallMember = Schema.Struct({
  member: Schema.Literal(true),
  url: InAppUrl,
  circle: Schema.Struct({ name: Schema.String, emoji: Schema.String }),
  workspace: Schema.NullOr(Schema.Struct({ name: Schema.String })),
});

export const ViewerCallWire = Schema.Union(
  Schema.Struct({ member: Schema.Literal(false) }),
  ViewerCallMember,
);

export type ViewerCall = typeof ViewerCallWire.Type;

export type ViewerCallMember = typeof ViewerCallMember.Type;

export const NOT_A_MEMBER: ViewerCall = { member: false };

export interface ViewerCallPathOptions {
  readonly surface: ViewerSurface;
  readonly token: string;
}

export const viewerCallPath = ({ surface, token }: ViewerCallPathOptions) =>
  `/api/viewer/${surface}/${encodeURIComponent(token)}`;

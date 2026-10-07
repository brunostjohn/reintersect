import { Schema } from "effect";

export const ConnectPeerKindSchema = Schema.Literal("reintersect", "slack", "discord");

export type ConnectPeerKind = Schema.Schema.Type<typeof ConnectPeerKindSchema>;

export const ConnectViewAuthorSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  avatarUrl: Schema.NullOr(Schema.String),
  kind: Schema.Literal("member", "external", "app", "imported", "agent"),
  workspaceName: Schema.NullOr(Schema.String),
  peerKind: Schema.NullOr(ConnectPeerKindSchema),
});

export type ConnectViewAuthor = Schema.Schema.Type<typeof ConnectViewAuthorSchema>;

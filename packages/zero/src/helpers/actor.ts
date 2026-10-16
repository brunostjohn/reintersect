import type { LiveSchema, Query } from "@reintersect/database/zero";

type BuilderSchema = LiveSchema;

export const withActorIdentity = <TReturn>(q: Query<"actor", BuilderSchema, TReturn>) =>
  q
    .related("member", (member) => member.related("user").one())
    .related("appStream", (stream) => stream.one())
    .related("sourcePeer", (peer) => peer.one())
    .related("appInstall", (install) => install.related("app", (app) => app.one()).one())
    .one();

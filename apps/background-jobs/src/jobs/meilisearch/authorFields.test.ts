import { describe, expect, it } from "@effect/vitest";
import { CIRCLE_AGENT_ACTOR_ID, CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/effect/schema";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect } from "effect";
import { appActorRow, installedAppActorRow } from "#testFixtures/actors";
import { searchAuthorFields } from "./authorFields";

describe("searchAuthorFields", () => {
  it.effect("indexes an agent reply under the agent name with no author or image", () =>
    Effect.gen(function* () {
      const fields = yield* searchAuthorFields({
        author: {
          id: CIRCLE_AGENT_ACTOR_ID,
          kind: "agent",
          displayName: null,
          avatarUrl: null,
          externalWorkspaceName: null,
          member: null,
          appStream: null,
          sourcePeer: null,
          appInstall: null,
        },
        appStream: null,
      });

      expect(fields).toStrictEqual({
        authorName: CIRCLE_AGENT_DISPLAY_NAME,
        authorKind: "agent",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("keeps the app identity and image for an app reply", () =>
    Effect.gen(function* () {
      const fields = yield* searchAuthorFields({
        author: appActorRow({ id: "actor-app-1", avatarUrl: "https://example.com/github.png" }),
        appStream: { id: "stream-1", name: "GitHub" },
      });

      expect(fields).toStrictEqual({
        appStreamId: "stream-1",
        appStreamName: "GitHub",
        authorAvatarUrl: "https://example.com/github.png",
        authorName: "GitHub",
        authorKind: "app",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("indexes an installed app reply under the app name", () =>
    Effect.gen(function* () {
      const fields = yield* searchAuthorFields({
        author: installedAppActorRow({ id: "actor-install-1" }),
        appStream: null,
      });

      expect(fields).toStrictEqual({ authorName: "Acme Deploys", authorKind: "app" });
    }).pipe(Effect.provide(S3TestLayer)),
  );
});

import type { MemoryPost } from "#memory/postSource";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { memoryOwner } from "#memory/memoryOwner";
import { appActorRow, memberActorRow } from "#testFixtures/actors";

const author = memberActorRow({ id: "member-author", userId: "user-author" });
const app = appActorRow({ id: "app-actor", streamId: "stream-1" });
const promoter = { id: "member-promoter", userId: "user-promoter" };
const creator = { id: "member-creator", userId: "user-creator" };

interface PostOptions {
  readonly author: MemoryPost["author"];
  readonly promotedByMember?: MemoryPost["promotedByMember"];
  readonly appStream?: MemoryPost["appStream"];
}

const post = (options: PostOptions): MemoryPost => ({
  id: "post-1",
  authorId: options.author.id,
  content: { type: "doc" },
  createdAt: new Date("2026-09-14T09:00:00.000Z"),
  teamId: "team-1",
  title: { type: "doc" },
  appStreamId: options.appStream === undefined ? null : "stream-1",
  promotedAt: options.promotedByMember ? new Date("2026-09-14T10:00:00.000Z") : null,
  engagedAt: options.promotedByMember ? null : new Date("2026-09-14T10:00:00.000Z"),
  author: options.author,
  promotedByMember: options.promotedByMember ?? null,
  appStream: options.appStream ?? null,
  team: { name: "Circle", orgId: "org-1", visibility: "public", org: { name: "Workspace" } },
});

describe("memoryOwner", () => {
  it("owns a member post by its author", () => {
    expect(memoryOwner(post({ author }))).toEqual(
      Option.some({ memberId: "member-author", userId: "user-author" }),
    );
  });

  it("owns a promoted app conversation by its promoter", () => {
    expect(
      memoryOwner(
        post({
          author: app,
          promotedByMember: promoter,
          appStream: { createdByMember: creator },
        }),
      ),
    ).toEqual(Option.some({ memberId: "member-promoter", userId: "user-promoter" }));
  });

  it("owns an unpromoted engaged stream conversation by the stream creator", () => {
    expect(memoryOwner(post({ author: app, appStream: { createdByMember: creator } }))).toEqual(
      Option.some({ memberId: "member-creator", userId: "user-creator" }),
    );
  });

  it("has no owner when the engaged stream's creator was deleted", () => {
    expect(memoryOwner(post({ author: app, appStream: { createdByMember: null } }))).toEqual(
      Option.none(),
    );
  });
});

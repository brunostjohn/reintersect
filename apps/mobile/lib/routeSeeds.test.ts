/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { Href } from "expo-router";
import { Option } from "effect";
import {
  conversationRouteId,
  conversationSeeds,
  createRouteSeeds,
  rememberConversationCircle,
} from "./routeSeeds";

interface Seed {
  readonly title: string;
}

const PLANNING: Seed = { title: "Planning" };

const LAUNCH: Seed = { title: "Launch" };

describe("createRouteSeeds", () => {
  it("knows nothing before a caller remembers a seed", () => {
    const seeds = createRouteSeeds<Seed>();

    expect(seeds.get("post-1")).toBeUndefined();
  });

  it("returns the last seed remembered for a route id", () => {
    const seeds = createRouteSeeds<Seed>();

    seeds.remember("post-1", PLANNING);
    seeds.remember("post-1", LAUNCH);

    expect(seeds.get("post-1")).toBe(LAUNCH);
  });

  it("forgets a seed once its live row arrives", () => {
    const seeds = createRouteSeeds<Seed>();

    seeds.remember("post-1", PLANNING);
    seeds.remember("post-2", LAUNCH);
    seeds.forget("post-1");

    expect(seeds.get("post-1")).toBeUndefined();
    expect(seeds.get("post-2")).toBe(LAUNCH);
  });

  it("keeps only the most recent seeds", () => {
    const seeds = createRouteSeeds<Seed>();
    const ids = Array.from({ length: 100 }, (_, index) => `post-${index}`);

    for (const id of ids) seeds.remember(id, PLANNING);

    expect(seeds.get("post-0")).toBeUndefined();
    expect(seeds.get("post-99")).toBe(PLANNING);
  });

  it("refreshes a remembered id so it outlives older seeds", () => {
    const seeds = createRouteSeeds<Seed>();
    const ids = Array.from({ length: 100 }, (_, index) => `post-${index}`);

    seeds.remember("post-kept", LAUNCH);
    for (const id of ids) {
      seeds.remember(id, PLANNING);
      seeds.remember("post-kept", LAUNCH);
    }

    expect(seeds.get("post-kept")).toBe(LAUNCH);
  });
});

describe("rememberConversationCircle", () => {
  it("stores the circle identity the pane header renders from", () => {
    rememberConversationCircle("post-design", {
      id: "team-design",
      slug: "design",
      name: "Design",
      emoji: "🎨",
      chat: true,
    });

    expect(conversationSeeds.get("post-design")).toEqual({
      teamId: "team-design",
      slug: "design",
      circleName: "Design",
      circleEmoji: "🎨",
      chat: true,
    });
  });
});

describe("conversationRouteId", () => {
  it("reads the conversation id from a conversation route", () => {
    const route: Href = {
      pathname: "/conversation/[id]",
      params: { id: "post-1", replyId: "r-1" },
    };

    expect(conversationRouteId(route)).toEqual(Option.some("post-1"));
  });

  it("ignores every other route", () => {
    expect(conversationRouteId("/circle/design")).toEqual(Option.none());
    expect(conversationRouteId({ pathname: "/agent/[id]", params: { id: "agent-1" } })).toEqual(
      Option.none(),
    );
  });
});

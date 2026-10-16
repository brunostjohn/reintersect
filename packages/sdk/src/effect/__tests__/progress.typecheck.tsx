import type { Equal, Expect } from "#app/__tests__/expect";
import { defineCommand, defineMessageAction } from "@reintersect/sdk/effect/app";
import { Context, Effect, Stream } from "effect";
import { type DeployFailed, Launch } from "./fixtures";

const shipped = (title: string) => ({
  visibility: "public" as const,
  block: Launch.insert({ title }),
});

export const Streamed = defineCommand("stream", { description: "Stream a launch" }, () =>
  Stream.make(shipped("v1"), shipped("v2")),
);

export type StreamedRequires = Expect<Equal<(typeof Streamed)["~requires"], "block:launch">>;

class Builds extends Context.Tag("Builds")<
  Builds,
  { readonly watch: Stream.Stream<string, DeployFailed> }
>() {}

export const Watched = defineMessageAction("watch", { label: "Watch the build" }, () =>
  Stream.unwrap(
    Effect.map(Builds, (builds) => Stream.map(builds.watch, (title) => shipped(title))),
  ),
);

export type WatchedServices = Expect<Equal<(typeof Watched)["~services"], Builds>>;

export type WatchedErrors = Expect<Equal<(typeof Watched)["~errors"], DeployFailed>>;

defineCommand("stream-typo", { description: "x" }, () =>
  // @ts-expect-error streamed block props are checked against the block's props schema
  Stream.make({ visibility: "public" as const, block: Launch.insert({ titel: "v1" }) }),
);

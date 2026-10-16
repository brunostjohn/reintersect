import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  connectedToolsCommandWithModel,
  connectedToolsCommandWithoutModel,
} from "#evals/connectedTools/commands";

const claimed = (command: Option.Option<unknown>) => Option.isSome(command);

const claims = (paths: ReadonlyArray<string>) => [
  claimed(connectedToolsCommandWithoutModel("run", paths)),
  claimed(connectedToolsCommandWithModel("run", paths)),
];

describe("connected tools eval commands", () => {
  it("runs with the reranker by default and without a model only when it is off", () => {
    expect(claims([])).toEqual([false, true]);
    expect(claims(["--rerank=on"])).toEqual([false, true]);
    expect(claims(["--rerank=off"])).toEqual([true, false]);
  });

  it("reports usage once for an unknown rerank value", () => {
    expect(claims(["--rerank=maybe"])).toEqual([true, false]);
  });
});

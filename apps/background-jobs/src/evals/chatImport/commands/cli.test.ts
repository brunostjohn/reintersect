import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  chatImportCommandWithModel,
  chatImportCommandWithoutModel,
} from "#evals/chatImport/commands/cli";

const routes = (command: string, paths: ReadonlyArray<string>) => ({
  withoutModel: Option.isSome<unknown>(chatImportCommandWithoutModel(command, paths)),
  withModel: Option.isSome<unknown>(chatImportCommandWithModel(command, paths)),
});

describe("chat-import eval CLI routing", () => {
  it("runs validate, compare and the offline matching eval without a model", () => {
    expect(routes("matching", ["validate"])).toEqual({ withoutModel: true, withModel: false });
    expect(routes("matching", ["compare", "a.json", "b.json"])).toEqual({
      withoutModel: true,
      withModel: false,
    });
    expect(routes("matching", ["run", "--offline"])).toEqual({
      withoutModel: true,
      withModel: false,
    });
  });

  it("runs the online matching eval with the model layer", () => {
    expect(routes("matching", ["run", "--classifier", "jev"])).toEqual({
      withoutModel: false,
      withModel: true,
    });
  });

  it("reports invalid matching arguments from exactly one class", () => {
    expect(routes("matching", ["run", "--runs", "9"])).toEqual({
      withoutModel: true,
      withModel: false,
    });
    expect(routes("matching", [])).toEqual({ withoutModel: true, withModel: false });
  });

  it("validates the channel kind corpus without a model and runs it with one", () => {
    expect(routes("channel-kind", ["validate"])).toEqual({ withoutModel: true, withModel: false });
    expect(routes("channel-kind", ["run", "--runs=1"])).toEqual({
      withoutModel: false,
      withModel: true,
    });
    expect(routes("channel-kind", ["run", "--runs=9"])).toEqual({
      withoutModel: true,
      withModel: false,
    });
  });

  it("leaves commands it does not own unrouted", () => {
    expect(routes("grouping", ["run"])).toEqual({ withoutModel: false, withModel: false });
  });
});

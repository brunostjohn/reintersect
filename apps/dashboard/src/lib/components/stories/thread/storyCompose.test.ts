import { m } from "@reintersect/copy/messages";
import { STORY_COMPOSE_PROMPT_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  storyComposeLine,
  storyComposeStalled,
  storyComposeView,
  storyThreadPrompt,
  storyThreadRefusal,
} from "./storyCompose";

const NOT_COMPOSING = { composeState: null, composePrompt: null, composeFailure: null };

describe("storyComposeView", () => {
  it("is empty for a written story", () => {
    expect(storyComposeView(NOT_COMPOSING)).toEqual(Option.none());
  });

  it("carries the trimmed prompt and the failure while composing", () => {
    expect(
      storyComposeView({
        composeState: "failed",
        composePrompt: "  everything about pricing ",
        composeFailure: "stories_off",
      }),
    ).toEqual(
      Option.some({ state: "failed", prompt: "everything about pricing", failure: "stories_off" }),
    );
  });

  it("reads an unknown or missing failure as a model failure", () => {
    expect(
      storyComposeView({ composeState: "failed", composePrompt: null, composeFailure: "nope" }),
    ).toEqual(Option.some({ state: "failed", prompt: "", failure: "model_failed" }));
  });
});

describe("storyComposeStalled", () => {
  it("asks for a retry only once finding or writing stopped", () => {
    expect(storyComposeStalled("finding")).toBe(false);
    expect(storyComposeStalled("writing")).toBe(false);
    expect(storyComposeStalled("empty")).toBe(true);
    expect(storyComposeStalled("failed")).toBe(true);
  });
});

describe("storyComposeLine", () => {
  it("names each composing state", () => {
    expect(storyComposeLine("finding")).toBe(m.stories_thread_finding());
    expect(storyComposeLine("writing")).toBe(m.stories_thread_writing());
    expect(storyComposeLine("empty")).toBe(m.stories_thread_empty());
    expect(storyComposeLine("failed")).toBe(m.stories_thread_failed());
  });
});

describe("storyThreadPrompt", () => {
  it("trims and accepts three to five hundred characters", () => {
    expect(storyThreadPrompt("  pricing  ")).toEqual(Option.some("pricing"));
    expect(storyThreadPrompt(" ab ")).toEqual(Option.none());
    expect(storyThreadPrompt("x".repeat(STORY_COMPOSE_PROMPT_MAX_LENGTH))).toEqual(
      Option.some("x".repeat(STORY_COMPOSE_PROMPT_MAX_LENGTH)),
    );
    expect(storyThreadPrompt("x".repeat(STORY_COMPOSE_PROMPT_MAX_LENGTH + 1))).toEqual(
      Option.none(),
    );
  });
});

describe("storyThreadRefusal", () => {
  it("recognises the composing limit and treats anything else as a failure", () => {
    expect(
      storyThreadRefusal({
        type: "app",
        message: "limit",
        details: { _tag: "InvalidArgumentException", message: "limit", argumentName: "prompt" },
      }),
    ).toBe("limit");
    expect(
      storyThreadRefusal({
        type: "app",
        message: "other",
        details: { _tag: "InvalidArgumentException", message: "other", argumentName: "storyId" },
      }),
    ).toBe("failed");
    expect(
      storyThreadRefusal({ type: "app", message: "no", details: { _tag: "NotAllowedException" } }),
    ).toBe("failed");
    expect(storyThreadRefusal(new Error("offline"))).toBe("failed");
  });
});

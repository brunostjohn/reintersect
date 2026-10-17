/// <reference types="jest" />

import type { ResultType } from "@reintersect/database/zero";
import type { ChatPageArgs, ChatView, ChatViewSource } from "./types";
import { ChatViews } from "./chatViews";

type PageListener = (data: readonly string[], resultType: ResultType) => void;

const fakeSource = () => {
  const live = new Set<object>();
  const listeners = new Set<PageListener>();
  const opened: ChatPageArgs<string>[] = [];
  const state: { rows: readonly string[]; resultType: ResultType } = {
    rows: ["a", "b"],
    resultType: "complete",
  };

  const view = (): ChatView<readonly string[]> => {
    const handle = {};
    live.add(handle);

    return {
      addListener: (listener) => {
        listeners.add(listener);
        listener(state.rows, state.resultType);
        return () => {
          listeners.delete(listener);
        };
      },
      destroy: () => {
        live.delete(handle);
      },
    };
  };

  const deliver = (rows: readonly string[], resultType: ResultType) => {
    state.rows = rows;
    state.resultType = resultType;
    for (const listener of listeners) listener(rows, resultType);
  };

  const source: ChatViewSource<string, string> = {
    page: (args) => {
      opened.push(args);
      return view();
    },
    single: () => ({ addListener: () => () => {}, destroy: () => {} }),
  };

  return { source, live, opened, state, deliver };
};

const ARGS: ChatPageArgs<string> = { dir: "backward", limit: 2, start: null };

describe("ChatViews freeze and revive", () => {
  it("keeps a frozen page's rows while its live view is gone", () => {
    const fake = fakeSource();
    const views = new ChatViews({ source: fake.source, onChange: () => {}, now: () => 0 });
    views.openPage("p", ARGS);

    views.freeze("p");

    expect(fake.live.size).toBe(0);
    expect(views.page("p")).toMatchObject({
      rows: ["a", "b"],
      resultType: "complete",
      frozen: true,
    });
  });

  it("never freezes a page the server has not confirmed", () => {
    const fake = fakeSource();
    fake.state.resultType = "unknown";
    const views = new ChatViews({ source: fake.source, onChange: () => {}, now: () => 0 });
    views.openPage("p", ARGS);

    views.freeze("p");

    expect(fake.live.size).toBe(1);
    expect(views.page("p")?.frozen).toBe(false);
  });

  it("revives with the same query and picks up rows that changed while frozen", () => {
    const fake = fakeSource();
    const onChange = jest.fn();
    const views = new ChatViews({ source: fake.source, onChange, now: () => 0 });
    views.openPage("p", ARGS);
    views.freeze("p");
    fake.state.rows = ["a", "b2"];

    views.revive("p");

    expect(fake.opened).toEqual([ARGS, ARGS]);
    expect(fake.live.size).toBe(1);
    expect(views.page("p")).toMatchObject({ rows: ["a", "b2"], frozen: false });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("keeps the frozen rows and their proof while a revived view has only a cached answer", () => {
    const fake = fakeSource();
    const views = new ChatViews({ source: fake.source, onChange: () => {}, now: () => 0 });
    views.openPage("p", ARGS);
    views.freeze("p");
    const frozenAt = views.revision;
    fake.state.rows = [];
    fake.state.resultType = "unknown";

    views.revive("p");

    expect(views.revision).toBeGreaterThan(frozenAt);
    expect(views.page("p")).toMatchObject({
      rows: ["a", "b"],
      resultType: "complete",
      frozen: true,
    });

    fake.deliver(["a"], "unknown");

    expect(views.page("p")).toMatchObject({ rows: ["a", "b"], resultType: "complete" });

    fake.deliver(["a", "b", "c"], "complete");

    expect(views.page("p")).toMatchObject({
      rows: ["a", "b", "c"],
      resultType: "complete",
      frozen: false,
    });
  });

  it("closes a frozen page without touching a destroyed view", () => {
    const fake = fakeSource();
    const views = new ChatViews({ source: fake.source, onChange: () => {}, now: () => 0 });
    views.openPage("p", ARGS);
    views.freeze("p");

    views.close("p");

    expect(views.page("p")).toBeUndefined();
  });
});

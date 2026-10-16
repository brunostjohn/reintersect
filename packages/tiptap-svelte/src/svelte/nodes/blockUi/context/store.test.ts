import { describe, expect, it } from "vitest";
import { IntegrationBlockStore } from "./store.svelte";

describe("IntegrationBlockStore", () => {
  it("returns typed field values and ignores values of another shape", () => {
    const store = new IntegrationBlockStore("block");

    store.set("title", "Checkout fails");
    store.set("notify", true);
    store.set("labels", ["bug", "checkout"]);
    store.set("owner", null);

    expect(store.text("title")).toBe("Checkout fails");
    expect(store.flag("notify")).toBe(true);
    expect(store.choices("labels")).toEqual(["bug", "checkout"]);
    expect(store.option("owner")).toBeNull();
    expect(store.text("notify")).toBeUndefined();
    expect(store.choices("title")).toBeUndefined();
    expect(store.option("missing")).toBeUndefined();
  });

  it("keeps a cleared value instead of falling back to the rendered default", () => {
    const store = new IntegrationBlockStore("block");

    store.set("deadline", null);

    expect(store.valueOr("deadline", "2026-10-12")).toBeNull();
    expect(store.valueOr("missing", "fallback")).toBe("fallback");
    expect(store.collect({ deadline: "2026-10-12", reason: "" })).toEqual({
      deadline: null,
      reason: "",
    });
  });

  it("clears a field error when the field changes and on reset", () => {
    const store = new IntegrationBlockStore("block");

    store.setErrors({ title: "Fill in this field.", body: "Too long" });
    store.set("title", "Fixed");

    expect(store.error("title")).toBeUndefined();
    expect(store.error("body")).toBe("Too long");

    store.reset(["title", "body"]);

    expect(store.value("title")).toBeUndefined();
    expect(store.error("body")).toBeUndefined();
  });

  it("remembers the selected tab per tab group", () => {
    const store = new IntegrationBlockStore("block");

    store.selectTab("tabs:Checks", "1");

    expect(store.tab("tabs:Checks")).toBe("1");
    expect(store.tab("tabs:Other")).toBeUndefined();
    expect(store.scope).toBe("block");
  });
});

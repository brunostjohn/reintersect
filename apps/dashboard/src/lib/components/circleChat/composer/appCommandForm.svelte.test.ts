import type { IntegrationCommandPick } from "@reintersect/tiptap-svelte";
import { describe, expect, it } from "vitest";
import { AppCommandForm, commandRejection } from "./appCommandForm.svelte";

const PICK: IntegrationCommandPick = {
  app: {
    appId: "app-1",
    installId: "install-1",
    slug: "acme",
    name: "Acme",
    dev: false,
    commands: [],
  },
  command: {
    name: "deploy",
    description: "Ship it",
    options: [
      { name: "service", description: "Service", type: "string", required: true },
      {
        name: "env",
        description: "Where",
        type: "choice",
        required: true,
        choices: [{ value: "prod", label: "Production" }],
      },
      { name: "count", description: "How many", type: "integer", required: false },
      { name: "notify", description: "Who", type: "member", required: false },
    ],
  },
};

describe("AppCommandForm", () => {
  it("shows required slots, keeps optional ones to add, and names the missing option", () => {
    const form = new AppCommandForm(PICK);

    expect(form.visible.map(({ name }) => name)).toEqual(["service", "env"]);
    expect(form.hidden.map(({ name }) => name)).toEqual(["count", "notify"]);
    expect(form.problem).toEqual({ option: "service", message: "Add service to run this" });

    form.setText("service", " api ");
    form.setText("env", "Prod");

    expect(form.problem?.option).toBe("env");

    form.accept("env", { label: "Production", value: "prod" });

    expect(form.problem).toBeUndefined();
    expect(form.values).toEqual({ service: "api", env: "prod" });
  });

  it("drops an accepted value once its text changes and checks numbers in added slots", () => {
    const form = new AppCommandForm(PICK);

    form.setText("service", "api");
    form.accept("env", { label: "Production", value: "prod" });

    expect(form.acceptedLabel("env")).toBe("Production");

    form.add("count");
    form.setText("count", "2.5");

    expect(form.problem).toEqual({ option: "count", message: "count needs a whole number" });

    form.setText("count", "3");
    form.setText("env", "Productio");

    expect(form.problem?.option).toBe("env");
    expect(form.acceptedLabel("env")).toBeUndefined();
    expect(form.values).toEqual({ service: "api", count: 3 });
  });

  it("adds optional options in the order they were picked and removes them with their values", () => {
    const form = new AppCommandForm(PICK);

    form.add("notify");
    form.add("count");
    form.add("notify");
    form.add("service");

    expect(form.visible.map(({ name }) => name)).toEqual(["service", "env", "notify", "count"]);
    expect(form.hidden).toEqual([]);

    form.accept("notify", {
      label: "Ada",
      value: { kind: "member", memberId: "m-2", name: "Ada" },
    });
    form.remove("notify");

    expect(form.visible.map(({ name }) => name)).toEqual(["service", "env", "count"]);
    expect(form.hidden.map(({ name }) => name)).toEqual(["notify"]);
    expect(form.textOf("notify")).toBe("");

    form.add("notify");

    expect(form.values).not.toHaveProperty("notify");
  });

  it("restores a previous run with its labels and only the optional slots it used", () => {
    const form = new AppCommandForm(PICK, {
      service: "api",
      env: "prod",
      notify: { kind: "member", memberId: "member-2", name: "Ada" },
    });

    expect(form.visible.map(({ name }) => name)).toEqual(["service", "env", "notify"]);
    expect(form.hidden.map(({ name }) => name)).toEqual(["count"]);
    expect(form.textOf("env")).toBe("Production");
    expect(form.textOf("notify")).toBe("Ada");
    expect(form.values).toEqual({
      service: "api",
      env: "prod",
      notify: { kind: "member", memberId: "member-2", name: "Ada" },
    });
  });

  it("clears a rejection as soon as an option changes", () => {
    const form = new AppCommandForm(PICK);

    form.reject({ message: "Acme can't use that value for env.", option: "env" });
    expect(form.rejection).toEqual({
      message: "Acme can't use that value for env.",
      option: "env",
    });

    form.setText("service", "a");
    expect(form.rejection).toBeNull();
  });
});

const rejected = (fields: { readonly reason: string; readonly option?: string }) => ({
  type: "app",
  message: "The app can't run this command",
  details: {
    _tag: "AppCommandRejectedException",
    message: "The app can't run this command",
    ...fields,
  },
});

describe("commandRejection", () => {
  it("explains typed rejections, keeps the option they name and falls back otherwise", () => {
    const rejection = (error: unknown) =>
      commandRejection({ error, app: "Acme", command: "/deploy" });

    expect(rejection(rejected({ reason: "missing", option: "env" }))).toEqual({
      message: "Acme needs env to run this.",
      option: "env",
    });
    expect(rejection(rejected({ reason: "invalid" })).message).toBe(
      "Acme can't use those options.",
    );
    expect(rejection(rejected({ reason: "unavailable" })).message).toBe(
      "Acme can't run commands here.",
    );
    expect(rejection({ type: "app", details: { reason: "missing", option: "env" } })).toEqual({
      message: "Couldn't run /deploy. Try again.",
    });
    expect(rejection(new Error("offline")).message).toBe("Couldn't run /deploy. Try again.");
  });
});

import type { AppDetail } from "./types";
import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppEnvVars from "./AppEnvVars.test.svelte";
import { STORY_APP, STORY_ENV_VARS } from "./storyApps";

vi.mock("$lib/effect", async () => (await import("./testEffect")).effectModuleMock());

afterEach(cleanup);

const app = STORY_APP as unknown as AppDetail;

describe("AppEnvVars", () => {
  it("lists keys per environment without ever showing values", async () => {
    render(AppEnvVars, { props: { app, envVars: STORY_ENV_VARS } });
    await tick();

    expect(screen.getAllByText("VERCEL_TOKEN")).toHaveLength(2);
    expect(screen.getByText("REGION")).toBeDefined();
    expect(screen.queryByText(/eu-west-1/)).toBeNull();
    expect(screen.getByRole("button", { name: "Delete REGION" })).toBeDefined();
  });

  it("asks for required manifest variables that an environment is missing", async () => {
    render(AppEnvVars, { props: { app, envVars: STORY_ENV_VARS } });
    await tick();

    expect(screen.getAllByRole("button", { name: "Add SLACK_WEBHOOK_URL" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Add VERCEL_TOKEN" })).toBeNull();
  });

  it("offers a retry when the variables fail to load", async () => {
    render(AppEnvVars, { props: { app, envVars: "error" } });

    expect(await screen.findAllByRole("button", { name: "Try again" })).toHaveLength(2);
  });
});

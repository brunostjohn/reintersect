import type { ComponentProps } from "svelte";
import { ChatNotificationModeSchema, TeamKindSchema } from "@reintersect/effect/schema";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CIRCLE_NOTIFICATION_MODES } from "$lib/components/teams/circleNotificationCopy";
import CircleSettingsSkeleton from "./CircleSettingsSkeleton.svelte";
import { circleSettingsSections } from "./circleSettingsSections";

vi.mock("$lib/hooks", () => ({
  useAgentMemoryFeature: () => ({ current: true }),
  useMemoryExtrasFeature: () => ({ current: true }),
}));

const CHAT_CIRCLE = {
  kind: "chat",
  external: false,
  visibility: "public",
  joinPolicy: "open",
} as const;

const renderSkeleton = (props: ComponentProps<typeof CircleSettingsSkeleton>) =>
  render(CircleSettingsSkeleton, { props });

const overviewRows = () => screen.queryAllByTestId("circle-settings-skeleton-row");

const options = () => screen.queryAllByTestId("circle-settings-skeleton-option");

afterEach(cleanup);

describe("CircleSettingsSkeleton", () => {
  it("draws the overview a member sees before the circle loads", () => {
    renderSkeleton({ variant: "overview", canManage: false, chatEnabled: true });

    const sections = circleSettingsSections({
      canManage: false,
      connections: false,
      chat: true,
      memory: true,
      integrations: true,
    });

    expect(sections).toEqual(["members", "emoji", "notifications", "statuses", "memory"]);
    expect(overviewRows()).toHaveLength(sections.length);
  });

  it("draws every overview row an admin of an external chat circle sees", () => {
    renderSkeleton({
      variant: "overview",
      canManage: true,
      chatEnabled: true,
      circle: { ...CHAT_CIRCLE, external: true },
    });

    const sections = circleSettingsSections({
      canManage: true,
      connections: true,
      chat: true,
      memory: true,
      integrations: true,
    });

    expect(overviewRows()).toHaveLength(sections.length);
  });

  it("leaves statuses out of a posts circle's overview", () => {
    renderSkeleton({
      variant: "overview",
      canManage: false,
      chatEnabled: true,
      circle: { ...CHAT_CIRCLE, kind: "posts" },
    });

    expect(overviewRows()).toHaveLength(4);
  });

  it("draws one notification option per chat notification mode", () => {
    renderSkeleton({ variant: "notifications", chatEnabled: true, circle: CHAT_CIRCLE });

    expect(options()).toHaveLength(ChatNotificationModeSchema.literals.length);
  });

  it("draws the circle notification modes when circle chat is off", () => {
    renderSkeleton({ variant: "notifications", chatEnabled: false, circle: CHAT_CIRCLE });

    expect(options()).toHaveLength(CIRCLE_NOTIFICATION_MODES.length);
  });

  it("draws one type option per circle kind on the general page", () => {
    renderSkeleton({ variant: "general", chatEnabled: true, circle: CHAT_CIRCLE });

    expect(options()).toHaveLength(TeamKindSchema.literals.length);
  });

  it("leaves the type section off the general page when circle chat is off", () => {
    renderSkeleton({ variant: "general", chatEnabled: false });

    expect(options()).toHaveLength(0);
  });

  it("draws the emoji card on the general page", () => {
    renderSkeleton({ variant: "general", chatEnabled: true, circle: CHAT_CIRCLE });

    expect(screen.queryAllByTestId("circle-settings-skeleton-emoji")).toHaveLength(1);
  });

  it("leaves the emoji card off an external circle's general page", () => {
    renderSkeleton({
      variant: "general",
      chatEnabled: true,
      circle: { ...CHAT_CIRCLE, external: true },
    });

    expect(screen.queryAllByTestId("circle-settings-skeleton-emoji")).toHaveLength(0);
  });
});

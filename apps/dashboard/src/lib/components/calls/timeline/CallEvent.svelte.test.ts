import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CallEventPlayground from "./CallEventPlayground.svelte";

afterEach(() => {
  cleanup();
});

describe("CallEvent", () => {
  it("names who started the call", () => {
    render(CallEventPlayground);

    expect(screen.getByText("Sam")).toBeTruthy();
    expect(screen.getByText("started a meeting")).toBeTruthy();
  });

  it("names who moved the call and the time it moved to", () => {
    render(CallEventPlayground, { kind: "callMoved" });

    const movedTo = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(Date.UTC(2026, 9, 2, 14, 0));

    expect(screen.getByText("Sam")).toBeTruthy();
    expect(screen.getByText(`moved the meeting to ${movedTo}`)).toBeTruthy();
  });

  it("summarizes an ended call and links to its recap once it's ready", () => {
    render(CallEventPlayground, { kind: "callEnded" });

    expect(screen.getByText("· 24 min · 4 people")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Meeting ended" }).getAttribute("href")).toBe(
      "/circles/product/conversation/post-1/call/call-1/summary?source=timeline",
    );
  });

  it("keeps the ended label inert while the call is still transcribing", () => {
    render(CallEventPlayground, { kind: "callEnded", processingStatus: "transcribing" });

    expect(screen.getByText("Meeting ended")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Meeting ended" })).toBeNull();
  });

  it("names someone from a connected workspace with their workspace", () => {
    render(CallEventPlayground, { by: "external", firstName: "Dana", lastName: "Okafor" });

    expect(screen.getByText("Dana Okafor · Rocicorp")).toBeTruthy();
    expect(screen.getByText("started a meeting")).toBeTruthy();
  });

  it("summarizes a mirrored call and links to its summary here", () => {
    render(CallEventPlayground, { host: "connected", kind: "callEnded" });

    expect(screen.getByText("· 24 min · 4 people")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Meeting ended" }).getAttribute("href")).toBe(
      "/circles/product/conversation/post-1/call/mirror-1/summary?source=timeline",
    );
  });
});

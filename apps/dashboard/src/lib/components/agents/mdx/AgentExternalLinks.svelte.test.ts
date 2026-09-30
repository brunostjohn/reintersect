import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AgentMarkdown from "./AgentExternalLinksHarness.test.svelte";

vi.mock("./registry", () => ({ AGENT_MDX_COMPONENTS: {} }));
vi.mock("$lib/constants", () => ({
  API_URL: "https://api.example.com",
  DASHBOARD_URL: "https://app.example.com",
  SHARE_URL: "https://shared.example.com",
}));

afterEach(cleanup);

describe("agent Markdown external references", () => {
  it("renders a Linear issue citation through the shared inline node", async () => {
    render(AgentMarkdown, {
      content: "See [REI-123](https://linear.app/example/issue/REI-123/demo).",
    });

    const link = await screen.findByRole("link", { name: "Linear issue: REI-123" });
    expect(link.getAttribute("data-type")).toBe("externalReference");
    expect(link.getAttribute("data-identifier")).toBe("REI-123");
    expect(link.getAttribute("aria-haspopup")).toBe("dialog");
  });

  it.each([
    ["https://github.com/acme/repo", "acme/repo"],
    ["https://github.com/acme/repo/pull/123#discussion_r1", "acme/repo#123"],
    ["https://github.com/acme/repo/actions/workflows/ci.yml", "acme/repo/actions/workflows/ci.yml"],
    [
      "https://github.com/acme/repo/actions/runs/456/attempts/2",
      "acme/repo/actions/runs/456/attempts/2",
    ],
    [
      "https://github.com/acme/repo/actions/runs/456/job/789#step:3:1",
      "acme/repo/actions/runs/456/job/789",
    ],
  ])("renders GitHub citations as interactive references: %s", async (url, identifier) => {
    render(AgentMarkdown, { content: `See [Review this](<${url}>).` });

    const link = await screen.findByRole("link", { name: /GitHub/ });
    expect(link.getAttribute("data-type")).toBe("externalReference");
    expect(link.getAttribute("data-identifier")).toBe(identifier);
    expect(link.getAttribute("href")).toBe(url);
    expect(link.getAttribute("aria-haspopup")).toBe("dialog");
    expect(link.textContent).toContain("Review this");
  });

  it("keeps custom plain link text inside the shared reference", async () => {
    render(AgentMarkdown, {
      content: "See [the tracking issue](https://linear.app/example/issue/REI-123).",
    });

    const link = await screen.findByRole("link", {
      name: "Linear issue: REI-123, the tracking issue",
    });
    expect(link.textContent).toContain("the tracking issue");
    expect(link.getAttribute("data-type")).toBe("externalReference");
  });

  it("retains ordinary links and Streamdown's normalized safe URL", async () => {
    render(AgentMarkdown, { content: "[Docs](HTTPS://EXAMPLE.COM/docs)" });

    const link = await screen.findByRole("link", { name: "Docs" });
    expect(link.getAttribute("href")).toBe("https://example.com/docs");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("data-type")).toBeNull();
  });

  it("does not turn an incomplete streamed link into a reference", () => {
    const { container } = render(AgentMarkdown, {
      content: "[REI-123](https://linear.app/example/issue/REI-123",
    });

    expect(container.querySelector('[data-type="externalReference"]')).toBeNull();
    expect(container.querySelector("a[href]")).toBeNull();
  });

  it("keeps JavaScript links blocked before the custom link snippet", async () => {
    const { container } = render(AgentMarkdown, { content: "[bad](javascript:alert%281%29)" });

    await screen.findByText("bad [blocked]");
    expect(container.querySelector("a[href]")).toBeNull();
    expect(container.querySelector("[data-streamdown-link-blocked]")).not.toBeNull();
  });

  it("keeps formatted custom label markup as a normal link", async () => {
    render(AgentMarkdown, { content: "[**the issue**](https://linear.app/example/issue/REI-123)" });

    const link = await screen.findByRole("link", { name: "the issue" });
    expect(link.querySelector("strong")).not.toBeNull();
    expect(link.getAttribute("data-type")).toBeNull();
  });

  it("respects the static-content gate while preserving reference identity", async () => {
    render(AgentMarkdown, {
      content: "[REI-123](https://linear.app/example/issue/REI-123)",
      interactive: false,
    });

    const link = await screen.findByRole("link", { name: "Linear issue: REI-123" });
    expect(link.getAttribute("data-type")).toBe("externalReference");
    expect(link.getAttribute("aria-haspopup")).toBeNull();
  });

  it("renders a call recap link as a call chip that keeps its moment", async () => {
    const recap = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";

    render(AgentMarkdown, { content: `We agreed on it [in the call](${recap}?segment=12).` });

    const link = await screen.findByRole("link", { name: /in the call/ });
    expect(link.getAttribute("data-type")).toBe("externalReference");
    expect(link.getAttribute("data-identifier")).toBe("call:call_1");
    expect(link.getAttribute("href")).toBe(`${recap}?segment=12`);
  });

  it("renders a call recap link on its own line as a call block", async () => {
    const recap = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";
    const { container } = render(AgentMarkdown, {
      content: `Here is the moment:\n\n[Pricing review](${recap}?segment=12)\n`,
    });

    await screen.findByText("Here is the moment:");
    expect(container.querySelector('[data-type="referenceBlock"]')).not.toBeNull();
  });

  it("keeps a share link as a link until the host says which call it names", async () => {
    const share = "https://shared.reintersect.com/call/N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

    render(AgentMarkdown, { content: `See [the recap](${share}).` });

    const link = await screen.findByRole("link", { name: "the recap" });
    expect(link.getAttribute("href")).toBe(share);
    expect(link.getAttribute("data-type")).toBeNull();
  });
});

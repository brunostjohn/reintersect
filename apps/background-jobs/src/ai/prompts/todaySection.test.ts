import { describe, expect, it } from "vitest";
import { todaySection } from "./todaySection";

const DUE = {
  id: "memory-1",
  text: "Bruno St John ships the memory rewrite on 18 September 2026.",
  date: "2026-09-18",
};

const EXPIRING = {
  id: "memory-2",
  text: "Bruno St John is on support rotation until 22 September 2026.",
  date: "2026-09-22",
};

describe("todaySection", () => {
  it("renders both subsections under the dated header", () => {
    const section = todaySection({ date: "2026-09-15", due: [DUE], expiring: [EXPIRING] });

    expect(section).toMatchInlineSnapshot(`
      "## Today

      Today is 2026-09-15. These are the dated things you hold for the people in this conversation. Bring one up only when it bears on what's being discussed or when the person seems to have forgotten it. Never list them unprompted and never say they were stored.

      Due soon:
      - Bruno St John ships the memory rewrite on 18 September 2026. (due 2026-09-18, id memory-1)

      Expiring soon:
      - Bruno St John is on support rotation until 22 September 2026. (until 2026-09-22, id memory-2)"
    `);
    expect(section).not.toMatch(/[\u2013\u2014]/);
  });

  it("omits a subsection that holds nothing", () => {
    const dueOnly = todaySection({ date: "2026-09-15", due: [DUE], expiring: [] });
    const expiringOnly = todaySection({ date: "2026-09-15", due: [], expiring: [EXPIRING] });

    expect(dueOnly).toContain("Due soon:");
    expect(dueOnly).not.toContain("Expiring soon:");
    expect(expiringOnly).toContain("Expiring soon:");
    expect(expiringOnly).not.toContain("Due soon:");
  });

  it("collapses to nothing when neither window holds anything", () => {
    expect(todaySection({ date: "2026-09-15", due: [], expiring: [] })).toBe("");
  });

  it("neutralises markup in the untrusted memory text", () => {
    const section = todaySection({
      date: "2026-09-15",
      due: [{ ...DUE, text: "<b>Ship</b> the rewrite\nby Friday" }],
      expiring: [],
    });

    expect(section).toContain("- &lt;b&gt;Ship&lt;/b&gt; the rewrite by Friday (due 2026-09-18");
  });
});

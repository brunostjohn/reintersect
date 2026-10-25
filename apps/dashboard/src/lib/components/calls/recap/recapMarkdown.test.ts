import { CALL_SUMMARY_REINTERSECT_OWNER } from "@reintersect/calls";
import { RECAP_SUMMARY_FIXTURES, recapCallFixture } from "@reintersect/recap-svelte/fixtures";
import { formatRecapDue } from "@reintersect/recap-svelte/time";
import { describe, expect, it } from "vitest";
import { recapMarkdown } from "./recapMarkdown";

const due = (date: string) => `due ${formatRecapDue(date, true)}`;

describe("recapMarkdown", () => {
  it("writes the spine first, then the notes by topic with nested bullets", () => {
    const markdown = recapMarkdown({ call: recapCallFixture(), transcript: undefined });

    expect(markdown).toBe(
      [
        "# Importer launch plan",
        "Importer rollout",
        "## The importer launches Thursday at ten percent",
        RECAP_SUMMARY_FIXTURES.decide.overview.text,
        "## Agreed",
        ["- Launch the importer on Thursday.", "- Start with ten percent of workspaces."].join(
          "\n",
        ),
        "## Next steps",
        [
          `- [ ] Add retry telemetry to the importer. (Sam Okafor, ${due("2026-09-24")})`,
          `- [ ] Send the partner brief. (Priya Shah, ${due("2026-09-25")})`,
          "- [ ] Draft the support heads-up.",
        ].join("\n"),
        "## Open questions",
        "- Does support need a heads-up before the ten percent rollout?",
        "## Notes",
        [
          "### Launch date",
          "- **Agreed:** Launch the importer on Thursday.",
          "- **Agreed:** Start with ten percent of workspaces.",
          "- Partners need the brief a day before launch.",
          "  - Thursday only works if the brief lands on Wednesday.",
          "### Importer reliability",
          "- Retries are the main open risk for the importer.",
          "  - Telemetry will show how often they fire.",
          "- **Answered question:** Who sends the partner brief?",
          "  - Priya sends it over by Friday. (Priya Shah)",
          "- **Open question:** Does support need a heads-up before the ten percent rollout?",
        ].join("\n"),
      ].join("\n\n"),
    );
  });

  it("says probably for a person heard only as a guessed voice", () => {
    const markdown = recapMarkdown({
      call: recapCallFixture({ probableRefs: ["n1", "t1.i1"] }),
      transcript: undefined,
    });

    expect(markdown).toContain(
      `- [ ] Send the partner brief. (Probably Priya Shah, ${due("2026-09-25")})`,
    );
    expect(markdown).toContain("  - Priya sends it over by Friday. (Probably Priya Shah)");
    expect(markdown).toContain(`(Sam Okafor, ${due("2026-09-24")})`);
  });

  it("splits an external call's next steps into theirs, yours and unassigned", () => {
    const markdown = recapMarkdown({
      call: recapCallFixture({ summary: RECAP_SUMMARY_FIXTURES.pitched }),
      transcript: undefined,
    });

    expect(markdown).toContain(
      [
        "## Next steps",
        [
          "### Northwind",
          `- [ ] Share the security questionnaire. (Priya Shah, ${due("2026-09-26")})`,
          "### Yours",
          `- [ ] Send pilot pricing for 40 seats. (Ada Lovelace, ${due("2026-09-25")})`,
          "- [ ] Set up a sandbox workspace for their team. (Sam Okafor)",
          "### Unassigned",
          "- [ ] Book a follow-up with their IT lead.",
        ].join("\n"),
      ].join("\n\n"),
    );
  });

  it("names Reintersect on a step the call gave it, with the rest of yours", () => {
    const { pitched } = RECAP_SUMMARY_FIXTURES;
    const summary = {
      ...pitched,
      nextSteps: [
        ...pitched.nextSteps,
        {
          owner: CALL_SUMMARY_REINTERSECT_OWNER,
          text: "Draft the pricing sheet.",
          due: null,
          cites: ["s5"],
        },
      ],
    };
    const markdown = recapMarkdown({ call: recapCallFixture({ summary }), transcript: undefined });

    expect(markdown).toContain(
      [
        "### Yours",
        `- [ ] Send pilot pricing for 40 seats. (Ada Lovelace, ${due("2026-09-25")})`,
        "- [ ] Set up a sandbox workspace for their team. (Sam Okafor)",
        "- [ ] Draft the pricing sheet. (Reintersect)",
        "### Unassigned",
        "- [ ] Book a follow-up with their IT lead.",
      ].join("\n"),
    );
  });

  it("sets out an offer as labelled figures and quotes with who said them", () => {
    expect(
      recapMarkdown({
        call: recapCallFixture({ summary: RECAP_SUMMARY_FIXTURES.assess }),
        transcript: undefined,
      }),
    ).toContain("## Offer from Northwind\n\n- Price per seat: $18 a month, billed yearly");
    expect(
      recapMarkdown({
        call: recapCallFixture({ summary: RECAP_SUMMARY_FIXTURES.learn }),
        transcript: undefined,
      }),
    ).toContain('- "If it remembered my column mapping, I\'d switch tomorrow." (Priya Shah)');
  });
});

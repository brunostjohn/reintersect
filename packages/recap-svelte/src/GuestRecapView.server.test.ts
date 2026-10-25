import type { ComponentProps } from "svelte";
import { Array } from "effect";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import GuestRecapView from "./GuestRecapView.svelte";
import { guestRecapFixture, RECAP_SUMMARY_FIXTURES } from "./recapFixtures";
import { apolloRecapImages } from "./recapImages";

const ORIGIN = "https://apollo.cdn.test";

const renderBody = (props: Partial<ComponentProps<typeof GuestRecapView>> = {}) =>
  render(GuestRecapView, {
    props: { recap: guestRecapFixture(), ...props },
  }).body;

describe("GuestRecapView on the server", () => {
  it("puts the summary, its spine and the topic notes in the HTML", () => {
    const body = renderBody();

    expect(body).toContain("The importer launches Thursday at ten percent");
    expect(body).toContain("Launch the importer on Thursday.");
    expect(body).toContain("Start with ten percent of workspaces.");
    expect(body).toContain("Add retry telemetry to the importer.");
    expect(body).toContain("Send the partner brief.");
    expect(body).toContain("Does support need a heads-up before the ten percent rollout?");
    expect(body).toContain("Retries are the main open risk for the importer.");
    expect(body).toContain("Telemetry will show how often they fire.");
    expect(body).toContain("Priya sends it over by Friday.");
    expect(body).toContain("Importer reliability");
    expect(body).toContain("Priya Shah (you)");
    expect(body).toContain("Transcribed and summarised with Reintersect");
  });

  it("orders the spine by the call's purpose and ends with the notes", () => {
    const body = renderBody().replaceAll(/<!--[\s\S]*?-->/gu, "");
    const headings = Array.map([...body.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/gu)], ([, heading]) =>
      (heading ?? "").replaceAll(/<[^>]+>/gu, "").trim(),
    );

    expect(headings).toEqual(["Agreed", "Next steps", "Open questions", "Notes"]);
  });

  it("groups an external call's next steps under the company and the workspace", () => {
    const body = renderBody({
      recap: guestRecapFixture({ summary: RECAP_SUMMARY_FIXTURES.pitched }),
    }).replaceAll(/<!--[\s\S]*?-->/gu, "");
    const groups = Array.map(
      [...body.matchAll(/<h4[^>]*class="text-sm[^"]*"[^>]*>\s*([^<]+?)\s*<\/h4>/gu)],
      ([, heading]) => heading,
    );

    expect(groups).toEqual(["Northwind", "Acme", "Unassigned"]);
    expect(body).not.toContain(">Yours<");
  });

  it("sets an offer out as its figures, labels first", () => {
    const body = renderBody({
      recap: guestRecapFixture({ summary: RECAP_SUMMARY_FIXTURES.assess }),
    }).replaceAll(/<!--[\s\S]*?-->/gu, "");

    expect(body).toContain("Offer from Northwind");
    expect(body).toMatch(/<dt[^>]*>Price per seat<\/dt>/u);
    expect(body).toContain("To confirm");
  });

  it("renders the notes alone when no spine section has items", () => {
    const body = renderBody({
      recap: guestRecapFixture({ summary: RECAP_SUMMARY_FIXTURES.notesOnly }),
    }).replaceAll(/<!--[\s\S]*?-->/gu, "");

    expect(body).toContain("Notes");
    expect(body).not.toContain("Next steps");
    expect(body).toContain("No retries fired over the weekend.");
  });

  it("heads the page with the call title and names only the workspace below it", () => {
    const body = renderBody().replaceAll(/<!--[\s\S]*?-->/gu, "");

    expect(body).toMatch(/<h1[^>]*>\s*Importer launch plan\s*<\/h1>/u);
    expect(body).toMatch(/>Acme<\/span>/u);
    expect(body).not.toContain("🚀");
    expect(body).not.toContain(">Product<");
    expect(body).not.toContain("Recap of the call");
  });

  it("never shows a guest the conversation's title", () => {
    const titled = renderBody();
    const untitled = renderBody({ recap: guestRecapFixture({ title: null }) }).replaceAll(
      /<!--[\s\S]*?-->/gu,
      "",
    );

    expect(titled).not.toContain("Importer rollout");
    expect(untitled).not.toContain("Importer rollout");
    expect(untitled).toMatch(/<h1[^>]*>\s*Meeting with Acme\s*<\/h1>/u);
  });

  it("gives guests the summary only: no transcript, chat or time chips", () => {
    const body = renderBody();

    expect(body).not.toContain("data-seg");
    expect(body).not.toContain("data-recap-message");
    expect(body).not.toContain("data-recap-panel-link");
    expect(body).not.toContain('aria-label="Transcript and chat"');
    expect(body).not.toContain("in the transcript");
  });

  it("shows the workspace logo from the image origin, or its initials without one", () => {
    expect(renderBody({ images: apolloRecapImages(ORIGIN) })).toContain(
      `src="${ORIGIN}/org-logos/acme.png"`,
    );
    expect(renderBody().replaceAll(/<!--[\s\S]*?-->/gu, "")).toMatch(/>AC<\/span>/u);
  });

  it("renders the start time and due dates in UTC so hydration keeps the same text", () => {
    const body = renderBody();

    expect(body).toMatch(/Tue, Sep 22, 3:00\sPM UTC/);
    expect(body).toContain("Due Sep 24");
    expect(body).toContain("Due Sep 25");
  });

  it("resolves avatar keys against the image origin it is given", () => {
    const recap = guestRecapFixture();
    const body = renderBody({
      recap: {
        ...recap,
        participants: recap.participants.map((person) =>
          person.id === "ada"
            ? { ...person, image: "users/ada.png", imageTransformedAt: 1_756_000_000_000 }
            : person,
        ),
      },
      images: apolloRecapImages(ORIGIN),
    });

    expect(body).toContain(`${ORIGIN}/users/ada.png`);
  });
});

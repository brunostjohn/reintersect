import { Either } from "effect";
import { describe, expect, it } from "vitest";
import {
  initialPropsValues,
  propsFormOf,
  propsFromValues,
} from "$lib/components/editor/adapters/integrationPropsForm";
import { LAUNCHPAD_CONFIG, LAUNCHPAD_RECONSENT, MIXED_CONFIG, REF_CONFIG } from "./consentFixtures";
import {
  configFieldLines,
  configFieldsOf,
  configIssuesOf,
  configProblemsOf,
  missingConfigFormOf,
} from "./installConfig";

const keysOf = (form: ReturnType<typeof propsFormOf>) => configFieldsOf(form).map(({ key }) => key);

describe("install config forms", () => {
  it("builds no settings without a schema", () => {
    expect(keysOf(propsFormOf(null))).toEqual([]);
  });

  it("reads $ref'd labels, secrets and choices", () => {
    const form = propsFormOf(REF_CONFIG);

    expect(form.fields).toMatchObject([
      { key: "team", kind: "text", label: "Vercel team", required: true },
      { key: "deployToken", kind: "secret", label: "Deploy token", saved: false },
      {
        key: "region",
        kind: "choice",
        label: "Build region",
        choices: [
          { label: "Washington, D.C.", value: "iad1" },
          { label: "Frankfurt", value: "fra1" },
        ],
      },
    ]);
  });

  it("prompts only for required keys the install hasn't configured", () => {
    const form = missingConfigFormOf({
      schema: LAUNCHPAD_RECONSENT.installConfig,
      configuredKeys: LAUNCHPAD_RECONSENT.configuredKeys,
    });

    expect(keysOf(form)).toEqual(["githubOrg"]);
    expect(
      keysOf(missingConfigFormOf({ schema: MIXED_CONFIG, configuredKeys: ["region"] })),
    ).toEqual(["projects"]);
  });

  it("maps form issues to the server's config problems and blocks on required fields it can't edit", () => {
    const form = propsFormOf(MIXED_CONFIG);
    const result = propsFromValues(form, initialPropsValues(form));

    expect(Either.isLeft(result)).toBe(true);
    expect(Either.isLeft(result) ? configIssuesOf(result.left) : []).toEqual([
      { key: "region", problem: "missing" },
      { key: "projects", problem: "missing" },
    ]);
    expect(configIssuesOf({ sampleRate: "number" })).toEqual([
      { key: "sampleRate", problem: "type" },
    ]);
  });

  it("splits issues between known fields and the form", () => {
    expect(
      configProblemsOf(propsFormOf(MIXED_CONFIG), [
        { key: "region", problem: "missing" },
        { key: "projects", problem: "missing" },
        { key: "", problem: "too-large" },
        { key: "legacy", problem: "unknown" },
        { key: "other", problem: "unknown" },
      ]),
    ).toEqual({
      fields: { region: "missing", projects: "missing" },
      form: ["too-large", "unknown"],
    });
  });

  it("words field problems by control", () => {
    const form = propsFormOf(LAUNCHPAD_CONFIG);

    expect(
      configFieldLines({
        form,
        problems: { team: "missing", environment: "missing", maxPreviews: "type" },
        appName: "Launchpad",
      }),
    ).toEqual({
      team: "Fill this in.",
      environment: "Choose an option.",
      maxPreviews: "Enter a whole number.",
    });
  });
});

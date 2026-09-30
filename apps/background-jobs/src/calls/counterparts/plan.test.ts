import { describe, expect, it } from "@effect/vitest";
import { HashSet, Option } from "effect";
import {
  domainDisplayName,
  domainLabel,
  domainMatchesName,
  emailDomainOf,
  planCounterparts,
} from "./plan";

const guest = (participantId: string, email: string | null, name: string | null = null) => ({
  email,
  name,
  participantId,
});

describe("domainLabel", () => {
  it("finds the company part of a domain, country code suffixes included", () => {
    expect(domainLabel("northwind.com")).toBe("northwind");
    expect(domainLabel("mail.northwind.com")).toBe("northwind");
    expect(domainLabel("acme.co.uk")).toBe("acme");
    expect(domainDisplayName("get-linear.io")).toBe("Get Linear");
  });

  it("matches a named company to its domain in either direction", () => {
    expect(domainMatchesName("northwind.com", "northwind traders")).toBe(true);
    expect(domainMatchesName("northwindtraders.com", "northwind")).toBe(true);
    expect(domainMatchesName("index.vc", "accel")).toBe(false);
    expect(domainMatchesName("ab.io", "ab testing")).toBe(false);
  });

  it("reads a domain only from a well formed address", () => {
    expect(emailDomainOf(" Alex@Northwind.COM ")).toStrictEqual(Option.some("northwind.com"));
    expect(emailDomainOf("alex@localhost")).toStrictEqual(Option.none());
    expect(emailDomainOf("a@b@c.com")).toStrictEqual(Option.none());
  });
});

describe("planCounterparts", () => {
  it("names the counterpart from the summary and gives it the only company domain", () => {
    const plan = planCounterparts({
      guests: [
        guest("p_alex", "alex@northwind.com", "Alex Chen"),
        guest("p_sam", "sam@gmail.com", "Sam"),
        guest("p_dana", "dana@reintersect.com", "Dana"),
        guest("p_link", null, "Link guest"),
      ],
      ownDomain: "reintersect.com",
      summaryName: " Northwind Traders ",
    });

    expect(plan.counterparts).toStrictEqual([
      {
        domain: "northwind.com",
        name: "Northwind Traders",
        named: true,
        normalizedName: "northwind traders",
      },
    ]);
    expect(plan.primaryKey).toStrictEqual(Option.some("northwind traders"));
    expect(plan.contacts).toStrictEqual([
      {
        counterpartKey: Option.some("northwind traders"),
        email: "alex@northwind.com",
        name: "Alex Chen",
        participantId: "p_alex",
      },
      {
        counterpartKey: Option.some("northwind traders"),
        email: "sam@gmail.com",
        name: "Sam",
        participantId: "p_sam",
      },
    ]);
    expect(HashSet.toValues(plan.internalParticipantIds)).toStrictEqual(["p_dana"]);
  });

  it("falls back to one counterpart per company domain when the summary names none", () => {
    const plan = planCounterparts({
      guests: [
        guest("p_ada", "ada@accel.com"),
        guest("p_ivo", "ivo@index.vc", "Ivo"),
        guest("p_ada_again", "ADA@accel.com", "Ada"),
      ],
      ownDomain: null,
      summaryName: null,
    });

    expect(
      plan.counterparts.map(({ name, domain, named }) => ({ name, domain, named })),
    ).toStrictEqual([
      { name: "Accel", domain: "accel.com", named: false },
      { name: "Index", domain: "index.vc", named: false },
    ]);
    expect(plan.primaryKey).toStrictEqual(Option.none());
    expect(
      plan.contacts.map(({ email, name, counterpartKey }) => ({ email, name, counterpartKey })),
    ).toStrictEqual([
      { email: "ada@accel.com", name: "Ada", counterpartKey: Option.some("accel") },
      { email: "ivo@index.vc", name: "Ivo", counterpartKey: Option.some("index") },
    ]);
  });

  it("gives the named counterpart the matching domain and keeps the other company apart", () => {
    const plan = planCounterparts({
      guests: [guest("p_ada", "ada@accel.com", "Ada"), guest("p_ivo", "ivo@index.vc", "Ivo")],
      ownDomain: null,
      summaryName: "Accel",
    });

    expect(plan.counterparts.map(({ name, domain }) => ({ name, domain }))).toStrictEqual([
      { name: "Accel", domain: "accel.com" },
      { name: "Index", domain: "index.vc" },
    ]);
    expect(plan.primaryKey).toStrictEqual(Option.some("accel"));
    expect(plan.contacts.map(({ counterpartKey }) => counterpartKey)).toStrictEqual([
      Option.some("accel"),
      Option.some("index"),
    ]);
  });

  it("names a contact from the address when the guest gave no name", () => {
    const plan = planCounterparts({
      guests: [guest("p_alex", "alex.chen@northwind.com", "Guest")],
      ownDomain: null,
      summaryName: null,
    });

    expect(plan.contacts.map(({ name }) => name)).toStrictEqual(["Alex Chen"]);
  });

  it("plans nothing for a call whose guests left no company trace", () => {
    const plan = planCounterparts({
      guests: [guest("p_link", null, "Link guest")],
      ownDomain: null,
      summaryName: null,
    });

    expect(plan.counterparts).toStrictEqual([]);
    expect(plan.contacts).toStrictEqual([]);
    expect(plan.primaryKey).toStrictEqual(Option.none());
  });
});

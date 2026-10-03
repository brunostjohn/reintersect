import type { DepartmentEntry } from "#evals/slack/workspace/types";
import { Array } from "effect";
import { TECHNICAL_DEPARTMENTS } from "#evals/slack/workspace/technicalDepartments";

const BUSINESS_DEPARTMENTS: ReadonlyArray<DepartmentEntry> = [
  {
    slug: "product",
    stems: ["product", "pm"],
    weight: 2,
    technical: false,
    customerFacing: false,
    teams: [
      {
        slug: "growth",
        stems: ["growth", "pm-growth"],
        topics: ["experiments", "activation", "signup-funnel", "pricing-tests"],
        weight: 1,
      },
      {
        slug: "core-product",
        stems: ["core-product", "core", "pm-core"],
        topics: ["roadmap", "customer-feedback", "specs", "discovery"],
        weight: 1,
      },
      {
        slug: "product-ops",
        stems: ["product-ops", "prodops"],
        topics: ["release-notes", "tooling", "product-analytics"],
        weight: 0.6,
      },
    ],
  },
  {
    slug: "design",
    stems: ["design", "des"],
    weight: 1.5,
    technical: false,
    customerFacing: false,
    teams: [
      {
        slug: "product-design",
        stems: ["product-design", "pd", "design-product"],
        topics: ["critiques", "figma", "handoff", "prototypes"],
        weight: 1,
      },
      {
        slug: "brand",
        stems: ["brand", "brand-design"],
        topics: ["logo", "illustrations", "brand-guidelines", "swag"],
        weight: 0.7,
      },
      {
        slug: "ux-research",
        stems: ["ux-research", "uxr", "research"],
        topics: ["interviews", "usability", "insights", "participant-pool"],
        weight: 0.6,
      },
      {
        slug: "design-systems",
        stems: ["design-systems", "dsys"],
        topics: ["tokens", "components", "icons"],
        weight: 0.5,
      },
    ],
  },
  {
    slug: "sales",
    stems: ["sales", "gtm"],
    weight: 3,
    technical: false,
    customerFacing: true,
    teams: [
      {
        slug: "emea",
        stems: ["sales-emea", "emea", "emea-sales"],
        topics: ["deals", "pipeline", "forecast", "renewals", "dach"],
        weight: 1,
      },
      {
        slug: "na",
        stems: ["sales-na", "amer", "na-sales"],
        topics: ["deals", "pipeline", "forecast", "territories", "east-coast"],
        weight: 1.2,
      },
      {
        slug: "apac",
        stems: ["sales-apac", "apac", "apac-sales"],
        topics: ["deals", "pipeline", "partners", "japan", "anz"],
        weight: 0.7,
      },
      {
        slug: "sdr",
        stems: ["sdr", "bdr", "sales-dev"],
        topics: ["outbound", "sequences", "meetings-booked", "lead-routing"],
        weight: 0.9,
      },
      {
        slug: "sales-ops",
        stems: ["sales-ops", "salesops", "revops"],
        topics: ["crm", "comp-plans", "quotas", "deal-desk"],
        weight: 0.5,
      },
      {
        slug: "enterprise",
        stems: ["enterprise", "ent", "sales-enterprise"],
        topics: ["strategic-accounts", "rfps", "security-reviews", "procurement-help"],
        weight: 0.7,
      },
    ],
  },
  {
    slug: "marketing",
    stems: ["marketing", "mktg"],
    weight: 2,
    technical: false,
    customerFacing: false,
    teams: [
      {
        slug: "content",
        stems: ["content", "mktg-content"],
        topics: ["blog", "newsletter", "social-media", "seo"],
        weight: 1,
      },
      {
        slug: "demand-gen",
        stems: ["demand-gen", "dg", "mktg-demand"],
        topics: ["campaigns", "paid-ads", "webinars", "attribution"],
        weight: 1,
      },
      {
        slug: "events",
        stems: ["events", "field-marketing", "mktg-events"],
        topics: ["conferences", "field-events", "booth", "sponsorships"],
        weight: 0.6,
      },
      {
        slug: "pmm",
        stems: ["pmm", "product-marketing"],
        topics: ["positioning", "competitive", "enablement", "messaging"],
        weight: 0.8,
      },
      {
        slug: "web-marketing",
        stems: ["web-marketing", "webmktg", "website"],
        topics: ["landing-pages", "cms", "site-analytics"],
        weight: 0.5,
      },
    ],
  },
  {
    slug: "customer-success",
    stems: ["customer-success", "cs", "cx"],
    weight: 2,
    technical: false,
    customerFacing: true,
    teams: [
      {
        slug: "csm",
        stems: ["csm", "account-management", "cs-accounts"],
        topics: ["health-scores", "qbr", "churn", "expansions"],
        weight: 1,
      },
      {
        slug: "support",
        stems: ["support", "cs-support", "helpdesk-team"],
        topics: ["tickets", "escalations", "macros", "tier2"],
        weight: 1.3,
      },
      {
        slug: "implementation",
        stems: ["implementation", "impl", "cs-onboarding"],
        topics: ["customer-onboarding", "data-imports", "kickoffs"],
        weight: 0.7,
      },
      {
        slug: "solutions",
        stems: ["solutions", "se", "sales-engineering"],
        topics: ["demos", "poc", "technical-questions", "sandbox-envs"],
        weight: 0.7,
      },
    ],
  },
  {
    slug: "finance",
    stems: ["finance", "fin"],
    weight: 1,
    technical: false,
    customerFacing: false,
    teams: [
      {
        slug: "accounting",
        stems: ["accounting", "acct"],
        topics: ["month-end-close", "ap", "ar", "audit"],
        weight: 1,
      },
      {
        slug: "fpa",
        stems: ["fpa", "fp-and-a"],
        topics: ["budget", "forecast-model", "board-metrics"],
        weight: 0.8,
      },
      {
        slug: "procurement",
        stems: ["procurement", "purchasing"],
        topics: ["vendors", "purchase-orders", "contract-review"],
        weight: 0.5,
      },
    ],
  },
  {
    slug: "people",
    stems: ["people", "hr", "ppl"],
    weight: 1,
    technical: false,
    customerFacing: false,
    teams: [
      {
        slug: "recruiting",
        stems: ["recruiting", "talent"],
        topics: ["interviews-scheduling", "sourcing", "offers", "referrals"],
        weight: 1.2,
      },
      {
        slug: "people-ops",
        stems: ["people-ops", "peopleops", "hr-ops"],
        topics: ["benefits", "onboarding-buddies", "policies", "performance-reviews"],
        weight: 1,
      },
      {
        slug: "learning",
        stems: ["learning", "l-and-d"],
        topics: ["training", "mentorship", "lunch-and-learn"],
        weight: 0.4,
      },
      {
        slug: "payroll",
        stems: ["payroll", "comp"],
        topics: ["payroll-runs", "expenses", "equity"],
        weight: 0.4,
      },
    ],
  },
  {
    slug: "legal",
    stems: ["legal"],
    weight: 0.5,
    technical: false,
    customerFacing: false,
    teams: [
      {
        slug: "commercial-legal",
        stems: ["commercial-legal", "legal-commercial", "contracts"],
        topics: ["ndas", "redlines", "msa-templates"],
        weight: 1,
      },
      {
        slug: "privacy",
        stems: ["privacy", "legal-privacy"],
        topics: ["gdpr", "dpa", "subject-requests"],
        weight: 0.6,
      },
      {
        slug: "compliance",
        stems: ["compliance", "legal-compliance"],
        topics: ["soc2", "iso27001", "audits"],
        weight: 0.6,
      },
    ],
  },
  {
    slug: "operations",
    stems: ["operations", "ops"],
    weight: 1,
    technical: false,
    customerFacing: false,
    teams: [
      {
        slug: "it",
        stems: ["it", "it-team", "helpdesk"],
        topics: ["laptops", "okta", "access-requests", "printers"],
        weight: 1,
      },
      {
        slug: "facilities",
        stems: ["facilities", "office-ops"],
        topics: ["seating", "mailroom", "office-maintenance"],
        weight: 0.6,
      },
      {
        slug: "bizops",
        stems: ["bizops", "strategy"],
        topics: ["okrs", "planning-cycle", "board-prep"],
        weight: 0.7,
      },
      {
        slug: "workplace",
        stems: ["workplace", "workplace-experience"],
        topics: ["offsites", "perks", "catering"],
        weight: 0.5,
      },
    ],
  },
];

export const DEPARTMENTS = Array.appendAll(TECHNICAL_DEPARTMENTS, BUSINESS_DEPARTMENTS);

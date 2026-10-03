import type { Array } from "effect";
import type { DepartmentEntry } from "#evals/slack/workspace/types";

export const TECHNICAL_DEPARTMENTS: Array.NonEmptyReadonlyArray<DepartmentEntry> = [
  {
    slug: "engineering",
    stems: ["engineering", "eng"],
    weight: 5,
    technical: true,
    customerFacing: false,
    teams: [
      {
        slug: "backend",
        stems: ["backend", "be", "eng-backend"],
        topics: ["api", "db-migrations", "queues", "perf", "auth-service", "graphql", "caching"],
        weight: 1.4,
      },
      {
        slug: "frontend",
        stems: ["frontend", "fe", "web"],
        topics: ["react", "css", "accessibility", "bundle-size", "web-perf", "i18n", "ui-kit"],
        weight: 1.3,
      },
      {
        slug: "platform",
        stems: ["platform", "plat", "eng-platform"],
        topics: ["kubernetes", "build-tools", "dev-env", "terraform", "service-mesh"],
        weight: 1,
      },
      {
        slug: "mobile",
        stems: ["mobile", "apps", "eng-mobile"],
        topics: ["ios", "android", "react-native", "app-store", "push"],
        weight: 1,
      },
      {
        slug: "infra",
        stems: ["infra", "infrastructure", "cloud"],
        topics: ["aws", "networking", "cloud-cost", "databases", "observability", "capacity"],
        weight: 1,
      },
      {
        slug: "data-eng",
        stems: ["data-eng", "de", "data-platform"],
        topics: ["pipelines", "airflow", "warehouse", "dbt", "kafka", "etl"],
        weight: 0.8,
      },
      {
        slug: "sre",
        stems: ["sre", "reliability"],
        topics: ["slos", "runbooks", "chaos", "error-budgets"],
        weight: 0.6,
      },
      {
        slug: "qa",
        stems: ["qa", "quality"],
        topics: ["test-automation", "e2e", "release-testing", "flaky-tests"],
        weight: 0.6,
      },
      {
        slug: "payments",
        stems: ["payments", "pay", "eng-payments"],
        topics: ["checkout", "invoicing", "stripe", "fraud", "ledger"],
        weight: 0.9,
      },
    ],
  },
  {
    slug: "data",
    stems: ["data", "data-team"],
    weight: 1.5,
    technical: true,
    customerFacing: false,
    teams: [
      {
        slug: "analytics",
        stems: ["analytics", "bi"],
        topics: ["dashboards", "metrics", "looker", "adhoc-requests"],
        weight: 1,
      },
      {
        slug: "data-science",
        stems: ["data-science", "ds"],
        topics: ["models", "experiment-analysis", "forecasting"],
        weight: 0.8,
      },
      {
        slug: "ml",
        stems: ["ml", "ml-eng", "machine-learning"],
        topics: ["training", "inference", "feature-store", "evals"],
        weight: 0.8,
      },
    ],
  },
  {
    slug: "security",
    stems: ["security", "sec"],
    weight: 1,
    technical: true,
    customerFacing: false,
    teams: [
      {
        slug: "appsec",
        stems: ["appsec", "sec-app"],
        topics: ["pentest", "vuln-mgmt", "bug-bounty", "secure-code"],
        weight: 1,
      },
      {
        slug: "secops",
        stems: ["secops", "sec-ops", "soc"],
        topics: ["siem", "threat-intel", "detections", "phishing"],
        weight: 1,
      },
      {
        slug: "grc",
        stems: ["grc", "sec-grc"],
        topics: ["risk", "vendor-security", "access-reviews"],
        weight: 0.6,
      },
    ],
  },
];

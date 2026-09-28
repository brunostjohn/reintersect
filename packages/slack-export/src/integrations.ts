import type { SlackAppToolkit, SlackDetectedIntegration, SlackIntegrationLog } from "./types.ts";
import { Array, Option, Order, pipe, Record } from "effect";

export const SLACK_APP_TOOLKITS: Record.ReadonlyRecord<string, SlackAppToolkit> = {
  linear: { slug: "linear", name: "Linear" },
  github: { slug: "github", name: "GitHub" },
  gitlab: { slug: "gitlab", name: "GitLab" },
  bitbucket: { slug: "bitbucket", name: "Bitbucket" },
  jira: { slug: "jira", name: "Jira" },
  confluence: { slug: "confluence", name: "Confluence" },
  notion: { slug: "notion", name: "Notion" },
  figma: { slug: "figma", name: "Figma" },
  asana: { slug: "asana", name: "Asana" },
  trello: { slug: "trello", name: "Trello" },
  clickup: { slug: "clickup", name: "ClickUp" },
  monday: { slug: "monday", name: "monday.com" },
  airtable: { slug: "airtable", name: "Airtable" },
  "google drive": { slug: "googledrive", name: "Google Drive" },
  "google calendar": { slug: "googlecalendar", name: "Google Calendar" },
  gmail: { slug: "gmail", name: "Gmail" },
  zoom: { slug: "zoom", name: "Zoom" },
  "google meet": { slug: "googlemeet", name: "Google Meet" },
  dropbox: { slug: "dropbox", name: "Dropbox" },
  loom: { slug: "loom", name: "Loom" },
  miro: { slug: "miro", name: "Miro" },
  hubspot: { slug: "hubspot", name: "HubSpot" },
  salesforce: { slug: "salesforce", name: "Salesforce" },
  intercom: { slug: "intercom", name: "Intercom" },
  zendesk: { slug: "zendesk", name: "Zendesk" },
  stripe: { slug: "stripe", name: "Stripe" },
  sentry: { slug: "sentry", name: "Sentry" },
  pagerduty: { slug: "pagerduty", name: "PagerDuty" },
  datadog: { slug: "datadog", name: "Datadog" },
  vercel: { slug: "vercel", name: "Vercel" },
  netlify: { slug: "netlify", name: "Netlify" },
  calendly: { slug: "calendly", name: "Calendly" },
  typeform: { slug: "typeform", name: "Typeform" },
  greenhouse: { slug: "greenhouse", name: "Greenhouse" },
  lever: { slug: "lever", name: "Lever" },
};

const INACTIVE_CHANGES = ["removed", "disabled"];

const normalizeAppName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const compact = (name: string) => name.replaceAll(" ", "");

const TOOLKIT_KEYS = Array.sort(
  Record.keys(SLACK_APP_TOOLKITS),
  Order.reverse(Order.mapInput(Order.number, (key: string) => key.length)),
);

const matchToolkit = (name: string) => {
  const normalized = normalizeAppName(name);

  return pipe(
    Array.findFirst(
      TOOLKIT_KEYS,
      (key) =>
        normalized === key ||
        normalized.startsWith(`${key} `) ||
        compact(normalized) === compact(key),
    ),
    Option.flatMap((key) => Record.get(SLACK_APP_TOOLKITS, key)),
  );
};

const logAppKey = (log: SlackIntegrationLog) =>
  log.appId ?? log.serviceId ?? normalizeAppName(log.appType ?? log.serviceType ?? "");

const activeLogNames = (logs: ReadonlyArray<SlackIntegrationLog>) =>
  pipe(
    Array.groupBy(logs, logAppKey),
    Record.values,
    Array.filterMap((entries) =>
      Array.last(
        Array.sort(
          entries,
          Order.mapInput(Order.number, (log: SlackIntegrationLog) => log.date?.getTime() ?? 0),
        ),
      ),
    ),
    Array.filter((latest) => !Array.contains(INACTIVE_CHANGES, latest.changeType)),
    Array.flatMap((latest) =>
      Array.filterMap([latest.serviceType, latest.appType], Option.fromNullable),
    ),
  );

interface DetectIntegrationsOptions {
  readonly botNames: ReadonlyArray<string>;
  readonly integrationLogs: ReadonlyArray<SlackIntegrationLog>;
}

export const detectIntegrations = ({ botNames, integrationLogs }: DetectIntegrationsOptions) =>
  pipe(
    [
      ...Array.map(botNames, (name) => ({ name, source: "bot" as const })),
      ...Array.map(activeLogNames(integrationLogs), (name) => ({ name, source: "log" as const })),
    ],
    Array.filterMap(({ name, source }) =>
      Option.map(
        matchToolkit(name),
        (toolkit): SlackDetectedIntegration => ({ ...toolkit, source }),
      ),
    ),
    Array.dedupeWith((left, right) => left.slug === right.slug),
    Array.sort(
      Order.mapInput(Order.string, (detected: SlackDetectedIntegration) =>
        detected.name.toLowerCase(),
      ),
    ),
  );

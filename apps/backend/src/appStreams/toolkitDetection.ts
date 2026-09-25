import type { AppStreamEvent } from "./types";
import { Array, Match, Option, Order, pipe, Record, Schema, String } from "effect";
import { collectDocumentNodes } from "#public/documentTraversal";

const TOOLKIT_DOMAINS: Readonly<Record<string, string>> = {
  "airtable.com": "airtable",
  "amplitude.com": "amplitude",
  "asana.com": "asana",
  "atlassian.com": "jira",
  "avatars.githubusercontent.com": "github",
  "atlassian.net": "jira",
  "bitbucket.org": "bitbucket",
  "calendly.com": "calendly",
  "circleci.com": "circleci",
  "clickup.com": "clickup",
  "cloudflare.com": "cloudflare",
  "datadoghq.com": "datadog",
  "discord.com": "discord",
  "dropbox.com": "dropbox",
  "figma.com": "figma",
  "github.com": "github",
  "gitlab.com": "gitlab",
  "grafana.com": "grafana",
  "heroku.com": "heroku",
  "hubspot.com": "hubspot",
  "intercom.com": "intercom",
  "linear.app": "linear",
  "mailchimp.com": "mailchimp",
  "miro.com": "miro",
  "mixpanel.com": "mixpanel",
  "monday.com": "monday",
  "netlify.com": "netlify",
  "notion.site": "notion",
  "notion.so": "notion",
  "npmjs.com": "npm",
  "pagerduty.com": "pagerduty",
  "posthog.com": "posthog",
  "railway.app": "railway",
  "render.com": "render",
  "salesforce.com": "salesforce",
  "sendgrid.com": "sendgrid",
  "sentry.io": "sentry",
  "shopify.com": "shopify",
  "slack-edge.com": "slack",
  "slack.com": "slack",
  "stripe.com": "stripe",
  "supabase.com": "supabase",
  "todoist.com": "todoist",
  "trello.com": "trello",
  "twilio.com": "twilio",
  "typeform.com": "typeform",
  "vercel.com": "vercel",
  "webflow.com": "webflow",
  "zendesk.com": "zendesk",
  "zoom.us": "zoom",
};

const URL_PATTERN = /https?:\/\/[^\s<>()[\]"'`]+/g;

const LinkMark = Schema.Struct({
  type: Schema.Literal("link"),
  attrs: Schema.Struct({ href: Schema.String }),
});

const decodeLinkMarks = Schema.decodeUnknownOption(
  Schema.Struct({ marks: Schema.Array(Schema.Unknown) }),
);

const decodeLinkMark = Schema.decodeUnknownOption(LinkMark);

const hostOf = (href: string) =>
  pipe(
    Option.fromNullable(URL.parse(href)),
    Option.filter((url) => url.protocol === "http:" || url.protocol === "https:"),
    Option.map((url) => pipe(url.hostname, String.toLowerCase, String.replace(/^www\./, ""))),
  );

const toolkitForHost = (host: string) => {
  const labels = String.split(host, ".");

  return pipe(
    labels,
    Array.map((_, index) => Array.join(Array.drop(labels, index), ".")),
    Array.findFirst((domain) => Record.get(TOOLKIT_DOMAINS, domain)),
  );
};

const bodyLinks = (body: AppStreamEvent["body"]) =>
  Match.value(body).pipe(
    Match.tag("Markdown", ({ markdown }) =>
      Array.map(Array.fromIterable(markdown.matchAll(URL_PATTERN)), ([href]) => href),
    ),
    Match.tag("Document", ({ document }) =>
      pipe(
        collectDocumentNodes(document),
        Array.flatMap(({ node }) =>
          Option.match(decodeLinkMarks(node), {
            onNone: () => [],
            onSome: ({ marks }) => Array.filterMap(marks, (mark) => decodeLinkMark(mark)),
          }),
        ),
        Array.map((mark) => mark.attrs.href),
      ),
    ),
    Match.exhaustive,
  );

const mostFrequent = (slugs: ReadonlyArray<string>) => {
  const count = (slug: string) => Array.filter(slugs, (candidate) => candidate === slug).length;

  return pipe(
    Array.dedupe(slugs),
    Array.sort(Order.reverse(Order.mapInput(Order.number, count))),
    Array.head,
  );
};

export const detectToolkitSlug = (event: AppStreamEvent) =>
  event.source === "github"
    ? Option.some("github")
    : pipe(
        Array.appendAll(Option.toArray(event.persona.avatarUrl), bodyLinks(event.body)),
        Array.filterMap(hostOf),
        Array.filterMap(toolkitForHost),
        mostFrequent,
      );

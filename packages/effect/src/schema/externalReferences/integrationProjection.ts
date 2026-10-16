import type {
  ConnectorResourceRecord,
  ConnectorResourceState,
} from "#schema/connectorResourceProjection";
import type {
  ConnectorResourceIntegrationDetails,
  ConnectorResourceSnapshot,
} from "#schema/connectorResources";
import type { IntegrationReferenceDetails, IntegrationReferenceStatusState } from "./integration";
import { Match, Option } from "effect";
import { linkHostname } from "#links/index";
import {
  CONNECTOR_RESOURCE_DETAILS_VERSION,
  ConnectorResourceIntegrationDetailsSchema,
} from "#schema/connectorResources";
import { withoutTypographicDashes } from "#schema/singleLineText";
import { integrationReferenceIdentifier, parseIntegrationRef } from "./integration";

const INTEGRATION_STATUS_STATES: Record<
  IntegrationReferenceStatusState,
  Pick<ConnectorResourceState, "terminal" | "tone">
> = {
  neutral: { tone: "neutral", terminal: false },
  queued: { tone: "neutral", terminal: false },
  running: { tone: "info", terminal: false },
  success: { tone: "success", terminal: true },
  warning: { tone: "warning", terminal: false },
  failure: { tone: "danger", terminal: true },
  done: { tone: "success", terminal: true },
  cancelled: { tone: "muted", terminal: true },
  skipped: { tone: "muted", terminal: true },
  blocked: { tone: "warning", terminal: false },
};

const AVAILABLE: ConnectorResourceState = { tone: "neutral", label: "Available", terminal: false };

const PENDING: ConnectorResourceState = { tone: "neutral", label: "Pending", terminal: false };

const UNAVAILABLE: ConnectorResourceState = {
  tone: "muted",
  label: "Unavailable",
  terminal: false,
};

const textOrNull = (value: string) => (value.length === 0 ? null : value);

const dateOrNull = (value: string | undefined) =>
  Option.getOrNull(
    Option.filter(
      Option.map(Option.fromNullable(value), (text) => new Date(text)),
      (date) => !Number.isNaN(date.getTime()),
    ),
  );

type IntegrationPresentation = Pick<
  ConnectorResourceIntegrationDetails,
  "block" | "blockText" | "icon" | "revision" | "status" | "subtitle" | "updatedAt" | "visibility"
>;

const presentationOf = ({
  block,
  blockText,
  icon,
  revision,
  status,
  subtitle,
  updatedAt,
  visibility,
}: IntegrationPresentation) => ({
  ...(subtitle === undefined ? {} : { subtitle }),
  ...(icon === undefined ? {} : { icon }),
  ...(status === undefined ? {} : { status }),
  ...(updatedAt === undefined ? {} : { updatedAt }),
  ...(block === undefined ? {} : { block }),
  ...(blockText === undefined ? {} : { blockText }),
  ...(revision === undefined ? {} : { revision }),
  ...(visibility === undefined ? {} : { visibility }),
});

export const integrationCandidate = (
  record: ConnectorResourceRecord,
  details: ConnectorResourceIntegrationDetails,
) =>
  Option.flatMap(parseIntegrationRef(record.externalRef), (identity) =>
    Option.map(Option.fromNullable(details.access), (access) => ({
      provider: "integration",
      ...identity,
      identifier: integrationReferenceIdentifier(identity),
      url: record.url,
      title: withoutTypographicDashes(record.title),
      description: textOrNull(record.description),
      access,
      ...(access === "granted" ? { summary: record.description, ...presentationOf(details) } : {}),
    })),
  );

const titleOf = ({ title, url }: IntegrationReferenceDetails) =>
  withoutTypographicDashes(textOrNull(title) ?? linkHostname(url));

const withheldSnapshot = (details: IntegrationReferenceDetails): ConnectorResourceSnapshot => ({
  url: details.url,
  title: titleOf(details),
  description: "",
  state: null,
  authorLogin: null,
  authorName: null,
  authorAvatarUrl: null,
  externalCreatedAt: null,
  externalUpdatedAt: null,
  details: ConnectorResourceIntegrationDetailsSchema.make({
    version: CONNECTOR_RESOURCE_DETAILS_VERSION,
    access: details.access,
  }),
});

export const integrationSnapshot = (details: IntegrationReferenceDetails) =>
  Match.value(details).pipe(
    Match.when(
      { access: "granted" },
      (granted): ConnectorResourceSnapshot => ({
        ...withheldSnapshot(granted),
        description: granted.summary,
        state: granted.status?.label ?? null,
        externalUpdatedAt: dateOrNull(granted.updatedAt),
        details: ConnectorResourceIntegrationDetailsSchema.make({
          version: CONNECTOR_RESOURCE_DETAILS_VERSION,
          access: granted.access,
          ...presentationOf(granted),
        }),
      }),
    ),
    Match.orElse(withheldSnapshot),
  );

export const integrationState = ({
  access,
  status,
}: ConnectorResourceIntegrationDetails): ConnectorResourceState =>
  Match.value(access).pipe(
    Match.when("granted", () =>
      Option.match(Option.fromNullable(status), {
        onNone: () => AVAILABLE,
        onSome: ({ label, state }): ConnectorResourceState => ({
          ...INTEGRATION_STATUS_STATES[state],
          label,
        }),
      }),
    ),
    Match.when(Match.undefined, () => PENDING),
    Match.orElse(() => UNAVAILABLE),
  );

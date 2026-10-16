import type { DeliveryActor } from "#app/catalogTypes";
import type { StatusState, Tone } from "#components/vocabulary";
import { Array, Schema } from "effect";

export const INCIDENT_PHASES = ["investigating", "identified", "monitoring", "resolved"] as const;

export const INCIDENT_UPDATE_LIMIT = 20;

export const IncidentPhaseSchema = Schema.Literal(...INCIDENT_PHASES);

export const IncidentPropsSchema = Schema.Struct({
  title: Schema.String,
  severity: Schema.Literal("sev1", "sev2", "sev3"),
  summary: Schema.optional(Schema.String),
  commander: Schema.optional(Schema.String),
  channelUrl: Schema.optional(Schema.String),
});

export const IncidentUpdateSchema = Schema.Struct({
  phase: IncidentPhaseSchema,
  text: Schema.String,
  by: Schema.optional(Schema.String),
});

export const IncidentStateSchema = Schema.Struct({
  phase: IncidentPhaseSchema,
  updates: Schema.Array(IncidentUpdateSchema),
  resolvedBy: Schema.optional(Schema.String),
});

export const IncidentAdvanceSchema = Schema.Struct({
  phase: Schema.Literal("identified", "monitoring"),
});

export const IncidentUpdateInputSchema = Schema.Struct({ text: Schema.String });

export type IncidentPhase = typeof IncidentPhaseSchema.Type;

export type IncidentProps = typeof IncidentPropsSchema.Type;

export type IncidentState = typeof IncidentStateSchema.Type;

export interface IncidentLabels {
  readonly phases: { readonly [P in IncidentPhase]: string };
  readonly severity: { readonly [S in IncidentProps["severity"]]: string };
  readonly severityLabel: string;
  readonly commander: string;
  readonly phaseLabel: string;
  readonly advance: { readonly identified: string; readonly monitoring: string };
  readonly resolve: string;
  readonly confirmTitle: string;
  readonly confirmBody: string;
  readonly postUpdate: string;
  readonly update: string;
  readonly send: string;
  readonly emptyUpdate: string;
  readonly channel: string;
  readonly resolved: (by: string | undefined) => string;
}

export const INCIDENT_LABELS: IncidentLabels = {
  phases: {
    investigating: "Investigating",
    identified: "Identified",
    monitoring: "Monitoring",
    resolved: "Resolved",
  },
  severity: { sev1: "SEV 1", sev2: "SEV 2", sev3: "SEV 3" },
  severityLabel: "Severity",
  commander: "Commander",
  phaseLabel: "Status",
  advance: { identified: "Mark identified", monitoring: "Start monitoring" },
  resolve: "Resolve",
  confirmTitle: "Resolve this incident?",
  confirmBody: "Everyone following the incident sees it as resolved.",
  postUpdate: "Post an update",
  update: "Update",
  send: "Post update",
  emptyUpdate: "Write an update first.",
  channel: "Open channel",
  resolved: (by) => (by === undefined ? "Incident resolved" : `Resolved by ${by}`),
};

export const INCIDENT_INITIAL_STATE: IncidentState = { phase: "investigating", updates: [] };

export const SEVERITY_TONE: {
  readonly [S in IncidentProps["severity"]]: Exclude<Tone, "neutral">;
} = {
  sev1: "danger",
  sev2: "warning",
  sev3: "info",
};

export const phaseStepState = (current: IncidentPhase, phase: IncidentPhase): StatusState => {
  const reached = INCIDENT_PHASES.indexOf(current);
  const position = INCIDENT_PHASES.indexOf(phase);

  if (current === "resolved" || position < reached) return "done";
  return position === reached ? "running" : "queued";
};

export const nextPhase = (current: IncidentPhase) =>
  current === "investigating" ? ("identified" as const) : ("monitoring" as const);

const byOf = (actor: DeliveryActor | undefined) => (actor === undefined ? {} : { by: actor.name });

const withUpdate = (state: IncidentState, update: typeof IncidentUpdateSchema.Type) =>
  Array.takeRight(Array.append(state.updates, update), INCIDENT_UPDATE_LIMIT);

export interface IncidentChange {
  readonly state: IncidentState;
  readonly actor: DeliveryActor | undefined;
  readonly labels: IncidentLabels;
}

export const advanceIncident = (change: IncidentChange, phase: "identified" | "monitoring") => ({
  state: {
    phase,
    updates: withUpdate(change.state, {
      phase,
      text: change.labels.phases[phase],
      ...byOf(change.actor),
    }),
  },
});

export const postIncidentUpdate = (change: IncidentChange, text: string) =>
  text.trim().length === 0
    ? { fieldErrors: { text: change.labels.emptyUpdate } }
    : {
        state: {
          updates: withUpdate(change.state, {
            phase: change.state.phase,
            text: text.trim(),
            ...byOf(change.actor),
          }),
        },
      };

export const resolveIncident = ({ actor, labels, state }: IncidentChange) => ({
  state: {
    phase: "resolved" as const,
    ...(actor === undefined ? {} : { resolvedBy: actor.name }),
    updates: withUpdate(state, { phase: "resolved", text: labels.phases.resolved, ...byOf(actor) }),
  },
  final: { summary: labels.resolved(actor?.name) },
});

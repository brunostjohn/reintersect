import type { ReactNode } from "react";
import type { EmailCallNoun, EmailSender, EmailWorkspace } from "#types";
import { Button, Heading, MetaLine, Quote, Text, Workspace } from "#components";
import { useEmailShell } from "#context";
import { guestCallTitle } from "#guestCall";
import { EmailShell } from "#shell";
import { EMAIL_LIGHT, typeStyle } from "#theme";

export type CallRecapStepSide = "them" | "us" | null;

export interface CallRecapStep {
  text: string;
  owner: string | null;
  due: string | null;
  mine: boolean;
  side: CallRecapStepSide;
}

export interface CallRecapLine {
  text: string;
  label: string | null;
  by: string | null;
}

export type CallRecapListKind =
  | "agreed"
  | "openQuestions"
  | "ideas"
  | "lessons"
  | "blocked"
  | "quotes"
  | "concerns"
  | "offer"
  | "claims";

export type CallRecapSection =
  | { kind: "nextSteps"; steps: CallRecapStep[] }
  | { kind: CallRecapListKind; lines: CallRecapLine[] };

interface CallRecapEmailProps {
  readonly url: string;
  readonly callTitle?: string;
  readonly workspace: EmailWorkspace;
  readonly headline: string;
  readonly overview: string;
  readonly counterpart: string | null;
  readonly sections: CallRecapSection[];
  readonly sender?: EmailSender;
  readonly noun: EmailCallNoun;
  readonly assetOrigin: string;
}

const ATTENDED: Record<EmailCallNoun, string> = { meeting: "in a meeting", call: "on a call" };

const LIST_TITLES: Record<Exclude<CallRecapListKind, "offer">, string> = {
  agreed: "Agreed",
  openQuestions: "Open questions",
  ideas: "Ideas",
  lessons: "Lessons",
  blocked: "Blocked",
  quotes: "Quotes",
  concerns: "Concerns",
  claims: "To confirm",
};

const SIDES: CallRecapStepSide[] = ["them", "us", null];

const BULLET_WIDTH = 20;

const META_TONES = {
  mine: { className: "em-ink", color: EMAIL_LIGHT.ink, weight: 500 },
  other: { className: "em-muted", color: EMAIL_LIGHT.muted, weight: 400 },
} as const;

const stepMeta = (step: CallRecapStep) =>
  [step.mine ? "You" : step.owner, step.due ? `Due ${step.due}` : null]
    .filter((part) => part !== null)
    .join(" · ");

const sectionTitle = (kind: CallRecapSection["kind"], counterpart: string | null) => {
  if (kind === "nextSteps") return "Next steps";
  if (kind !== "offer") return LIST_TITLES[kind];

  return counterpart === null ? "The offer" : `Offer from ${counterpart}`;
};

const sideLabel = (side: CallRecapStepSide, labels: Record<"them" | "us", string>) =>
  side === null ? "Unassigned" : labels[side];

const LABEL_TONES = {
  section: { className: "em-muted", color: EMAIL_LIGHT.muted },
  group: { className: "em-soft", color: EMAIL_LIGHT.soft },
} as const;

interface LabelProps {
  readonly children: ReactNode;
  readonly group?: boolean;
}

const Label = ({ children, group = false }: LabelProps) => {
  const { scale } = useEmailShell();
  const kind = group ? "group" : "section";
  const margins = {
    section: `${scale.spacing.section}px 0 ${scale.spacing.tight * 2}px`,
    group: `${scale.spacing.block}px 0 ${scale.spacing.tight}px`,
  };

  return (
    <p
      className={LABEL_TONES[kind].className}
      style={{
        ...typeStyle(scale.meta),
        fontWeight: 500,
        color: LABEL_TONES[kind].color,
        margin: margins[kind],
      }}
    >
      {children}
    </p>
  );
};

interface PointProps {
  readonly children: ReactNode;
  readonly meta?: string;
  readonly mine?: boolean;
}

const Point = ({ children, meta, mine = false }: PointProps) => {
  const { scale } = useEmailShell();
  const tone = META_TONES[mine ? "mine" : "other"];
  const rowGap = `${scale.spacing.tight * 2}px`;

  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
      <tbody>
        <tr>
          <td
            className="em-muted"
            width={BULLET_WIDTH}
            data-skip-in-text
            style={{
              ...typeStyle(scale.body),
              color: EMAIL_LIGHT.muted,
              width: `${BULLET_WIDTH}px`,
              verticalAlign: "top",
              paddingBottom: rowGap,
            }}
          >
            •
          </td>
          <td style={{ verticalAlign: "top", paddingBottom: rowGap }}>
            <p
              className="em-ink"
              style={{ ...typeStyle(scale.body), margin: 0, color: EMAIL_LIGHT.ink }}
            >
              {children}
            </p>
            {meta ? (
              <p
                className={tone.className}
                style={{
                  ...typeStyle(scale.meta),
                  margin: 0,
                  color: tone.color,
                  fontWeight: tone.weight,
                }}
              >
                {meta}
              </p>
            ) : null}
          </td>
        </tr>
      </tbody>
    </table>
  );
};

interface StepPointsProps {
  readonly steps: CallRecapStep[];
}

const StepPoints = ({ steps }: StepPointsProps) =>
  steps.map((step) => (
    <Point key={step.text} meta={stepMeta(step)} mine={step.mine}>
      {step.text}
    </Point>
  ));

interface NextStepsProps {
  readonly steps: CallRecapStep[];
  readonly counterpart: string | null;
  readonly workspaceName: string;
}

const NextSteps = ({ steps, counterpart, workspaceName }: NextStepsProps) => {
  if (counterpart === null) return <StepPoints steps={steps} />;

  return SIDES.map((side) => {
    const grouped = steps.filter((step) => step.side === side);

    return grouped.length === 0 ? null : (
      <div key={side ?? "unassigned"}>
        <Label group>{sideLabel(side, { them: counterpart, us: workspaceName })}</Label>
        <StepPoints steps={grouped} />
      </div>
    );
  });
};

interface LinePointProps {
  readonly line: CallRecapLine;
}

const LinePoint = ({ line }: LinePointProps) => (
  <Point meta={line.by ?? undefined}>
    {line.label ? (
      <span className="em-muted" style={{ color: EMAIL_LIGHT.muted }}>
        {`${line.label}: `}
      </span>
    ) : null}
    {line.text}
  </Point>
);

interface RecapSectionProps {
  readonly section: CallRecapSection;
  readonly counterpart: string | null;
  readonly workspaceName: string;
}

const RecapSection = ({ section, counterpart, workspaceName }: RecapSectionProps) => {
  if (section.kind === "nextSteps") {
    return (
      <NextSteps steps={section.steps} counterpart={counterpart} workspaceName={workspaceName} />
    );
  }

  if (section.kind === "quotes") {
    return section.lines.map((line) => (
      <Quote key={line.text} by={line.by ?? undefined}>
        {`“${line.text}”`}
      </Quote>
    ));
  }

  return section.lines.map((line) => <LinePoint key={`${line.label}:${line.text}`} line={line} />);
};

interface ReadTheRecapProps {
  readonly url: string;
}

const ReadTheRecap = ({ url }: ReadTheRecapProps) => {
  const { scale } = useEmailShell();

  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0}>
      <tbody>
        <tr>
          <td
            style={{
              paddingTop: `${scale.spacing.section}px`,
              paddingBottom: `${scale.spacing.block}px`,
            }}
          >
            <Button href={url}>Read the full recap</Button>
          </td>
        </tr>
      </tbody>
    </table>
  );
};

export const createCallRecapEmail = (props: CallRecapEmailProps) => <CallRecapEmail {...props} />;

export const CallRecapEmail = ({
  url,
  callTitle,
  workspace,
  headline,
  overview,
  counterpart,
  sections,
  sender,
  noun,
  assetOrigin,
}: CallRecapEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview={headline}
    why={`You're getting this because you were ${ATTENDED[noun]} with ${workspace.name}, which shares ${noun} recaps with guests.`}
  >
    <Workspace {...workspace} size="meta" spacing="tight" />
    <Heading spacing="tight">{headline}</Heading>
    <MetaLine spacing="block">
      {guestCallTitle({ callTitle, workspaceName: workspace.name, noun })}
    </MetaLine>
    <Text spacing="none">{overview}</Text>
    {sections.map((section) => (
      <div key={section.kind}>
        <Label>{sectionTitle(section.kind, counterpart)}</Label>
        <RecapSection section={section} counterpart={counterpart} workspaceName={workspace.name} />
      </div>
    ))}
    <ReadTheRecap url={url} />
    <MetaLine spacing="none">
      The full recap has the notes from every topic. The link is just for you and works for 30 days.
    </MetaLine>
  </EmailShell>
);

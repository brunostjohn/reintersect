import type { ActionRef, FormActionRef, SectionHandle } from "#components/handles";
import type { IncidentLabels, IncidentProps, IncidentState } from "./incidentParts";
import { Array } from "effect";
import {
  Actions,
  Block,
  Button,
  Callout,
  Fact,
  Facts,
  Form,
  Item,
  ItemList,
  Section,
  Status,
  Step,
  Steps,
  Text,
  TextInput,
} from "#components/index";
import { INCIDENT_PHASES, nextPhase, phaseStepState, SEVERITY_TONE } from "./incidentParts";

export interface IncidentViewProps {
  readonly props: IncidentProps;
  readonly state: IncidentState;
  readonly actions: {
    readonly advance: {
      readonly with: (args: { readonly phase: "identified" | "monitoring" }) => ActionRef<false>;
    };
    readonly resolve: ActionRef<true>;
    readonly postUpdate: FormActionRef<{ readonly text: string }>;
  };
  readonly sections: { readonly update: SectionHandle };
  readonly labels: IncidentLabels;
}

const IncidentUpdates = ({ labels, state }: Pick<IncidentViewProps, "labels" | "state">) =>
  Array.isNonEmptyReadonlyArray(state.updates) ? (
    <ItemList>
      {Array.map(Array.reverse(Array.takeRight(state.updates, 3)), (update) =>
        Item({
          description:
            update.by === undefined
              ? labels.phases[update.phase]
              : `${labels.phases[update.phase]} by ${update.by}`,
          children: update.text,
        }),
      )}
    </ItemList>
  ) : null;

const IncidentControls = ({ actions, labels, props, sections, state }: IncidentViewProps) => {
  const next = nextPhase(state.phase);

  return (
    <>
      <Section handle={sections.update} collapsed>
        <Form action={actions.postUpdate} submitLabel={labels.send}>
          {(fields) => <TextInput field={fields.text} label={labels.update} multiline required />}
        </Form>
      </Section>
      <Actions>
        {state.phase === "monitoring" ? null : (
          <Button label={labels.advance[next]} action={actions.advance.with({ phase: next })} />
        )}
        <Button
          label={labels.resolve}
          icon="check"
          action={actions.resolve}
          confirm={{ title: labels.confirmTitle, body: labels.confirmBody }}
        />
        <Button type="toggle" label={labels.postUpdate} section={sections.update} />
        {props.channelUrl === undefined ? null : (
          <Button type="link" label={labels.channel} icon="external-link" href={props.channelUrl} />
        )}
      </Actions>
    </>
  );
};

export const IncidentView = (view: IncidentViewProps) => {
  const { labels, props, state } = view;
  const severity = labels.severity[props.severity];
  const resolved = state.phase === "resolved";

  return (
    <Block summary={`${severity} ${props.title}: ${labels.phases[state.phase]}`}>
      <Callout
        tone={resolved ? "success" : SEVERITY_TONE[props.severity]}
        title={`${severity} ${props.title}`}
      >
        <Text>
          {resolved
            ? labels.resolved(state.resolvedBy)
            : (props.summary ?? labels.phases[state.phase])}
        </Text>
      </Callout>
      <Steps>
        {Array.map(INCIDENT_PHASES, (phase) =>
          Step({ label: labels.phases[phase], state: phaseStepState(state.phase, phase) }),
        )}
      </Steps>
      <Facts>
        <Fact label={labels.severityLabel}>{severity}</Fact>
        <Fact label={labels.phaseLabel}>
          <Status state={resolved ? "success" : "running"} label={labels.phases[state.phase]} />
        </Fact>
        {props.commander === undefined ? null : (
          <Fact label={labels.commander}>{props.commander}</Fact>
        )}
      </Facts>
      <IncidentUpdates labels={labels} state={state} />
      {resolved ? null : <IncidentControls {...view} />}
    </Block>
  );
};

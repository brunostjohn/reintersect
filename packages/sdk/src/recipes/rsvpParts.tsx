import type { ActionRef, InputHandle } from "#components/handles";
import { Option, Schema } from "effect";
import { choice } from "#app/action";
import {
  Actions,
  Block,
  Button,
  Callout,
  ChoiceGroup,
  Fact,
  Facts,
  Header,
  MetaItem,
  MetaList,
  Metric,
  Metrics,
  Progress,
  Section,
  Status,
  Text,
  Time,
} from "#components/index";

export const RSVP_CHOICES = ["going", "maybe", "declined"] as const;

export const rsvpInputs = () => ({ rsvp: choice(RSVP_CHOICES) });

export const RsvpPropsSchema = Schema.Struct({
  title: Schema.String,
  startsAt: Schema.optional(Schema.String),
  location: Schema.optional(Schema.String),
  capacity: Schema.optional(Schema.Number.pipe(Schema.int(), Schema.positive())),
});

export const RsvpStateSchema = Schema.Struct({
  going: Schema.Number,
  maybe: Schema.Number,
  declined: Schema.Number,
  closed: Schema.Boolean,
});

export type RsvpProps = typeof RsvpPropsSchema.Type;

export type RsvpState = typeof RsvpStateSchema.Type;

export interface RsvpLabels {
  readonly question: string;
  readonly going: string;
  readonly maybe: string;
  readonly declined: string;
  readonly spots: string;
  readonly full: string;
  readonly organizer: string;
  readonly close: string;
  readonly confirmTitle: string;
  readonly confirmBody: string;
  readonly closed: string;
  readonly summary: (state: RsvpState) => string;
}

export const RSVP_LABELS: RsvpLabels = {
  question: "Are you coming?",
  going: "Going",
  maybe: "Maybe",
  declined: "Can't go",
  spots: "Spots taken",
  full: "This event is full.",
  organizer: "Only you can see this",
  close: "Close RSVPs",
  confirmTitle: "Close RSVPs?",
  confirmBody: "People can no longer change their answer.",
  closed: "RSVPs closed",
  summary: ({ going, maybe }) => `${going} going, ${maybe} maybe`,
};

export const RSVP_INITIAL_STATE: RsvpState = { going: 0, maybe: 0, declined: 0, closed: false };

const CountsSchema = Schema.Struct({
  rsvp: Schema.Struct({ going: Schema.Number, maybe: Schema.Number, declined: Schema.Number }),
});

export const tallyRsvp = (tallies: unknown) =>
  Option.match(Schema.decodeUnknownOption(CountsSchema)(tallies), {
    onNone: () => ({}),
    onSome: ({ rsvp }) => ({ state: rsvp }),
  });

export const closeRsvp = (tallies: unknown, labels: RsvpLabels) =>
  Option.match(Schema.decodeUnknownOption(CountsSchema)(tallies), {
    onNone: () => ({
      state: { closed: true },
      final: { summary: labels.summary(RSVP_INITIAL_STATE) },
    }),
    onSome: ({ rsvp }) => ({
      state: { ...rsvp, closed: true },
      final: { summary: labels.summary({ ...rsvp, closed: true }) },
    }),
  });

export interface RsvpViewProps {
  readonly props: RsvpProps;
  readonly state: RsvpState;
  readonly input: InputHandle<(typeof RSVP_CHOICES)[number]>;
  readonly actions: { readonly tally: ActionRef<false>; readonly close: ActionRef<true> };
  readonly labels: RsvpLabels;
}

interface RsvpCapacityProps {
  readonly capacity: number;
  readonly labels: RsvpLabels;
  readonly state: RsvpState;
}

const RsvpCapacity = ({ capacity, labels, state }: RsvpCapacityProps) =>
  state.going >= capacity ? (
    <Callout tone="warning">
      <Text>{labels.full}</Text>
    </Callout>
  ) : (
    <Progress label={labels.spots} value={state.going} max={capacity} />
  );

const RsvpOrganizer = ({ actions, labels, state }: Omit<RsvpViewProps, "props" | "input">) => (
  <>
    <Section audience="creator" title={labels.organizer}>
      <Facts>
        <Fact label={labels.declined}>{String(state.declined)}</Fact>
      </Facts>
    </Section>
    {state.closed ? null : (
      <Actions audience="creator">
        <Button
          label={labels.close}
          icon="lock"
          action={actions.close}
          confirm={{ title: labels.confirmTitle, body: labels.confirmBody }}
        />
      </Actions>
    )}
  </>
);

export const RsvpView = ({ actions, input, labels, props, state }: RsvpViewProps) => (
  <Block summary={`${props.title}: ${labels.summary(state)}`}>
    <Header trailing={state.closed ? <Status state="done" label={labels.closed} /> : undefined}>
      {props.title}
    </Header>
    {props.startsAt === undefined && props.location === undefined ? null : (
      <MetaList>
        {props.startsAt === undefined ? null : (
          <MetaItem icon="calendar">
            <Time datetime={props.startsAt} format="datetime" />
          </MetaItem>
        )}
        {props.location === undefined ? null : <MetaItem icon="map-pin">{props.location}</MetaItem>}
      </MetaList>
    )}
    <ChoiceGroup
      input={input}
      label={labels.question}
      appearance="segmented"
      results="integration"
      onChange={actions.tally}
      labels={{ going: labels.going, maybe: labels.maybe, declined: labels.declined }}
    />
    <Metrics>
      <Metric label={labels.going} value={state.going} />
      <Metric label={labels.maybe} value={state.maybe} />
    </Metrics>
    {props.capacity === undefined ? null : (
      <RsvpCapacity capacity={props.capacity} labels={labels} state={state} />
    )}
    <RsvpOrganizer actions={actions} labels={labels} state={state} />
  </Block>
);

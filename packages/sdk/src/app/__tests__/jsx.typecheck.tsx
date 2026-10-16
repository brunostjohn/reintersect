import { choice, defineAction, defineBlock } from "@reintersect/sdk/app";
import {
  Actions,
  Block,
  Button,
  ChoiceGroup,
  DateTimePicker,
  Form,
  Section,
  Text,
  Toggle,
} from "@reintersect/sdk/components";
import { z } from "zod";
import { abort, launchStatus, promote, setDeadline } from "./fixtures";

const toggle = defineAction(
  "toggle-notify",
  { input: z.object({ notify: z.boolean(), reason: z.string() }) },
  async () => ({ notice: "ok" }),
);

const Playground = defineBlock({
  type: "playground",
  props: z.object({ title: z.string() }),
  state: z.object({ status: launchStatus, deadline: z.string().optional() }),
  initialState: { status: "open" },
  inputs: { verdict: choice(["go", "nogo"]) },
  sections: ["settings"],
  actions: { promote, abort, setDeadline, toggle },
});

Playground.render(async (props, { actions, inputs, sections }) => (
  <Block summary={props.title}>
    {/* @ts-expect-error labels must cover every choice value */}
    <ChoiceGroup input={inputs.verdict} label="Verdict" labels={{ go: "Go" }} />
    <ChoiceGroup
      input={inputs.verdict}
      label="Verdict"
      // @ts-expect-error labels cannot add values the input does not have
      labels={{ go: "Go", nogo: "No", maybe: "?" }}
    />
    <ChoiceGroup input={inputs.verdict} label="Verdict" labels={{ go: "Go", nogo: "No go" }} />
    {/* @ts-expect-error Section takes a section handle, not a string id */}
    <Section handle="settings">x</Section>
    <Section handle={sections.settings} title="Settings">
      <Form action={actions.setDeadline} submitLabel="Save">
        {(fields) => (
          <>
            <DateTimePicker field={fields.deadline} label="Deadline" />
            <Toggle field={fields.notify} label="Notify" />
            {/* @ts-expect-error misspelt field */}
            <DateTimePicker field={fields.deadlne} label="Deadline" />
            {/* @ts-expect-error a boolean field cannot bind to DateTimePicker */}
            <DateTimePicker field={fields.notify} label="Notify" />
          </>
        )}
      </Form>
      <Form action={actions.toggle} submitLabel="Save">
        {(fields) => (
          <>
            {/* @ts-expect-error a free-text string field cannot bind to Toggle */}
            <Toggle field={fields.reason} label="Reason" />
            <DateTimePicker field={fields.reason} label="Reason" />
          </>
        )}
      </Form>
      {/* @ts-expect-error forms need an action with an input schema */}
      <Form action={actions.abort} submitLabel="Save">
        {() => null}
      </Form>
      {/* @ts-expect-error forms need a submit label */}
      <Form action={actions.setDeadline}>{() => null}</Form>
    </Section>
    <Text audience={{ members: ["member_1"] }}>only for member_1</Text>
    <Text>done</Text>
    <Actions audience="creator">
      {/* @ts-expect-error destructive actions require confirm */}
      <Button label="Promote" action={actions.promote.with({ environment: "staging" })} />
      <Button
        label="Promote to staging"
        action={actions.promote.with({ environment: "staging" })}
        confirm={{ title: "Promote to staging?", body: "Staging gets this build." }}
      />
      <Button
        label="Promote now"
        action={actions.promote.with({ environment: "staging" })}
        // @ts-expect-error confirm needs a title
        confirm={{ body: "Promote?" }}
      />
      <Button label="Abort" action={actions.abort} />
      <Button type="toggle" label="Settings" section={sections.settings} />
    </Actions>
  </Block>
));

Playground.render(async (props) => (
  <Block summary={props.title}>
    <Text>Links</Text>
    <Actions>
      <Button type="link" label="Docs" href="https://example.com" icon="external-link" />
      <Button type="copy" label="Copy" copy="deploy-123" icon="copy" />
      {/* @ts-expect-error icon names are a closed union */}
      <Button type="link" label="Launch" href="https://example.com" icon="rokcet" />
      {/* @ts-expect-error section takes a section handle, not a string id */}
      <Button type="toggle" label="Settings" section="settings" />
    </Actions>
  </Block>
));

Playground.render(async (props, { actions }) => (
  <Block summary={props.title}>
    <Text>Audience</Text>
    {/* @ts-expect-error audience is a closed vocabulary */}
    <Actions audience="everyone">
      <Button label="Abort" action={actions.abort} />
    </Actions>
  </Block>
));

Playground.render(async () => (
  // @ts-expect-error Block requires summary
  <Block>
    <Text>missing summary</Text>
  </Block>
));

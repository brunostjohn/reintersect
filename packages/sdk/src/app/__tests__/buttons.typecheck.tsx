import { defineBlock } from "@reintersect/sdk/app";
import { Actions, Block, Button, Form, Text, TextInput } from "@reintersect/sdk/components";
import { z } from "zod";
import { abort, launchStatus, promote, setDeadline } from "./fixtures";

declare const pick: boolean;

export const Buttons = defineBlock({
  type: "buttons",
  props: z.object({}),
  state: z.object({ status: launchStatus, deadline: z.string().optional() }),
  initialState: { status: "open" },
  sections: ["settings"],
  actions: { promote, abort, setDeadline },
}).render(async (_props, { actions, sections }) => (
  <Block summary="buttons">
    <Form action={actions.setDeadline} submitLabel="Save">
      {(fields) => <TextInput field={fields.deadline} label="Deadline" />}
    </Form>

    {/* @ts-expect-error a form names its submit button */}
    <Form action={actions.setDeadline}>
      {(fields) => <TextInput field={fields.deadline} label="Deadline" />}
    </Form>

    <Text>Every button below sits in the action zone.</Text>
    <Actions>
      <Button label="Abort" action={actions.abort} />
      <Button type="action" label="Abort now" action={actions.abort} audience="admins" />
      <Button
        label="Promote"
        icon="rocket"
        action={actions.promote.with({ environment: "production" })}
        confirm={{ title: "Promote?", body: "Production gets this build." }}
      />
      <Button type="link" label="Docs" href="https://example.com" />
      <Button type="copy" label="Copy id" copy="dpl_123" />
      <Button type="toggle" label="Settings" section={sections.settings} />

      {/* @ts-expect-error default type is action: destructive actions need confirm */}
      <Button label="Promote" action={actions.promote.with({ environment: "staging" })} />

      {/* @ts-expect-error an action that may be destructive still needs confirm */}
      <Button
        label="Either"
        action={pick ? actions.abort : actions.promote.with({ environment: "staging" })}
      />

      {/* @ts-expect-error href on an action button */}
      <Button label="Abort" action={actions.abort} href="https://example.com" />

      {/* @ts-expect-error action on a link button */}
      <Button type="link" label="Docs" href="https://example.com" action={actions.abort} />

      {/* @ts-expect-error missing href for type="link" */}
      <Button type="link" label="Docs" />

      {/* @ts-expect-error confirm on a link button */}
      <Button type="link" label="Docs" href="https://x" confirm={{ title: "t" }} />

      {/* @ts-expect-error copy needs the copy text */}
      <Button type="copy" label="Copy" />

      {/* @ts-expect-error toggle needs a section handle */}
      <Button type="toggle" label="Settings" />

      {/* @ts-expect-error submit buttons come from Form submitLabel */}
      <Button type="submit" label="Save" />

      {/* @ts-expect-error unknown button type */}
      <Button type="menu" label="More" />

      {/* @ts-expect-error a button with neither type nor action */}
      <Button label="Nothing" />

      {/* @ts-expect-error Reintersect decides emphasis: the first zone button is primary */}
      <Button label="Abort" action={actions.abort} emphasis="primary" />

      {/* @ts-expect-error Reintersect decides size from the button's position */}
      <Button label="Abort" action={actions.abort} size="sm" />

      {/* @ts-expect-error hide what doesn't apply instead of disabling it */}
      <Button label="Abort" action={actions.abort} disabled />

      {/* @ts-expect-error hide what doesn't apply instead of explaining a disabled state */}
      <Button label="Abort" action={actions.abort} disabledReason="Already aborted" />

      <Button
        label="Promote"
        action={actions.promote.with({ environment: "production" })}
        // @ts-expect-error the destructive action sets the danger treatment, not the confirm
        confirm={{ title: "Promote?", confirmLabel: "Promote", tone: "danger" }}
      />

      {/* @ts-expect-error the spinner and chevron icons are reserved for Reintersect */}
      <Button type="copy" label="Copy" copy="x" icon="loader" />

      {/* @ts-expect-error buttons take no variant */}
      <Button label="Abort" action={actions.abort} variant="danger" />
    </Actions>
  </Block>
));

import type { BlockSpec } from "#app/specTypes";
import { describe, expect, it } from "@effect/vitest";
import { choice, defineAction, defineBlock } from "@reintersect/sdk/app";
import {
  Actions,
  AvatarStack,
  Badge,
  Block,
  Bold,
  Button,
  Callout,
  Chart,
  ChoiceGroup,
  Code,
  Column,
  Columns,
  DateTimePicker,
  Divider,
  Duration,
  Fact,
  Facts,
  File,
  Footer,
  Form,
  Header,
  Heading,
  Icon,
  Image,
  InlineCode,
  Item,
  ItemList,
  Link,
  ListItem,
  Menu,
  MenuItem,
  MenuSeparator,
  MetaItem,
  MetaList,
  Metric,
  Metrics,
  Paragraph,
  Person,
  Progress,
  Prose,
  Quote,
  Reference,
  Row,
  Section,
  Select,
  Stack,
  Status,
  Step,
  Steps,
  Tab,
  Table,
  Tabs,
  Text,
  TextInput,
  Time,
  Toggle,
  UnorderedList,
} from "@reintersect/sdk/components";
import { Effect } from "effect";
import { z } from "zod";
import { renderBlockTree } from "#app/render";
import { blockTreeIssues } from "#components/__tests__/blockValidator";

const status = z.enum(["open", "approved", "rejected"]);

const approve = defineAction("approve", { state: z.object({ status }) }, async () => ({
  state: { status: "approved" },
}));

const reject = defineAction(
  "reject",
  {
    input: z.object({
      reason: z.string(),
      notify: z.boolean(),
      due: z.string(),
      project: z.string().optional(),
    }),
    destructive: true,
  },
  async () => ({ notice: "Rejected" }),
);

const assign = defineAction(
  "assign",
  { args: z.object({ memberId: z.string() }) },
  async () => ({}),
);

const searchProjects = defineAction("search-projects", { readOnly: true }, async () => ({
  options: [],
}));

const archive = defineAction("archive", { destructive: true }, async () => ({}));

const Kitchen = defineBlock({
  type: "kitchen",
  props: z.object({ title: z.string() }),
  state: z.object({ status }),
  initialState: { status: "open" },
  inputs: { vote: choice(["yes", "no"], { anonymous: true }) },
  sections: ["reject"],
  actions: { approve, reject, assign, searchProjects },
}).render((props, { actions, inputs, sections, state }) => (
  <Block summary={`${props.title} is ${state.status}`}>
    <Header
      href="https://github.com/acme/app/pull/1"
      leading={<Icon name="git-pull-request" label="Pull request" />}
      trailing={<Status state="running" label="Open" />}
    >
      {props.title} #1
    </Header>
    <MetaList>
      <MetaItem>
        <Person
          name="Bruno"
          href="https://github.com/bruno"
          avatarSrc="https://example.com/a.png"
        />
      </MetaItem>
      <MetaItem icon="git-branch">
        <InlineCode>feat/blocks</InlineCode> into <InlineCode>dev</InlineCode>
      </MetaItem>
    </MetaList>
    <Facts>
      <Fact label="Labels">
        <Badge label="sdk" swatch="#0e8a16" /> <Badge label="ui" tone="info" />{" "}
        <Badge label="flaky" icon="flame" />
      </Fact>
    </Facts>
    <Metrics>
      <Metric
        label="Error rate"
        value={0.002}
        format="percent"
        delta={{ value: -0.001, goodWhen: "down" }}
      />
      <Metric label="p95" value={180} unit="ms" trend={[210, 195, 180]} />
      <Metric label="Spend" value={1200} format="currency" currency="USD" />
    </Metrics>
    <Progress label="Canary" value={25} />
    <Progress label="Hosts" value={3} max={8} unit="hosts" />
    <AvatarStack people={[{ name: "Ada" }, { name: "Grace", memberId: "member_1" }]} />
    <Callout tone="warning" title="Change freeze">
      Approve before <Bold>Thursday</Bold>, <Time datetime={new Date("2026-10-08T18:00:00Z")} />.
      Read the <Link href="https://example.com/freeze">freeze notes</Link>.
    </Callout>
    <Heading level={2}>Notes</Heading>
    <Prose>
      <Paragraph>Plain prose.</Paragraph>
      <UnorderedList>
        <ListItem>One</ListItem>
      </UnorderedList>
      <Heading level={3}>Nested heading</Heading>
    </Prose>
    <Code language="ts">{"const ok = true;"}</Code>
    <Quote by="Ada" at="2026-10-04">
      Ship it.
    </Quote>
    <Columns>
      <Column>
        <Text muted maxLines={2}>
          Took <Duration ms={90_000} />
        </Text>
      </Column>
      <Column>
        <Image src="https://example.com/chart.png" alt="Chart" aspect="16:9" />
      </Column>
    </Columns>
    <Tabs>
      <Tab label="Checks" count={2}>
        <Steps>
          <Step label="Typecheck" state="success" />
          <Step label="Tests" state="failure" description="2 failed" />
        </Steps>
      </Tab>
      <Tab label="Files">
        <Table
          label="Changed files"
          columns={[
            { key: "path", label: "Path", kind: "text" },
            { key: "added", label: "Added", kind: "number", unit: "lines" },
            { key: "at", label: "At", kind: "time" },
          ]}
          rows={[
            {
              key: "1",
              cells: { path: "src/app.ts", added: 12, at: new Date("2026-10-04T10:00:00Z") },
              menu: [{ label: "Assign me", action: actions.assign.with({ memberId: "member_1" }) }],
            },
          ]}
        />
        <Chart
          kind="bar"
          title="Added lines"
          unit="lines"
          series={[{ name: "Added", points: [{ label: "a", value: 1 }] }]}
        />
      </Tab>
    </Tabs>
    <ItemList>
      <Item href="https://example.com/1" description="Second line" trailing={<Badge label="new" />}>
        First item
      </Item>
    </ItemList>
    <File
      name="report.pdf"
      href="https://example.com/report.pdf"
      sizeBytes={1024}
      mimeType="application/pdf"
    />
    <Reference url="https://github.com/acme/app/pull/2" display="block" />
    <ChoiceGroup
      input={inputs.vote}
      label="Vote"
      labels={{ yes: "Yes", no: { label: "No", description: "Needs more work" } }}
    />
    <Row>
      <Text>Branch feat/blocks</Text>
      <Button type="copy" label="Copy id" copy="pr_1" />
    </Row>
    <Divider />
    <Section handle={sections.reject} title="Reject with a reason" collapsed>
      <Form action={actions.reject} submitLabel="Reject">
        {(fields) => (
          <Stack>
            <TextInput field={fields.reason} label="Reason" multiline required />
            <Toggle field={fields.notify} label="Notify the author" />
            <DateTimePicker field={fields.due} label="Due" mode="date" />
            <Select field={fields.project} label="Project" options={actions.searchProjects} />
          </Stack>
        )}
      </Form>
    </Section>
    <Actions>
      <Button label="Approve" icon="check" action={actions.approve} />
      <Button type="toggle" label="Reject" section={sections.reject} />
      <Button type="link" label="Open" href="https://github.com/acme/app/pull/1" />
      <Button type="copy" label="Copy branch" copy="feat/blocks" />
      <Menu label="More">
        <MenuItem label="Assign me" action={actions.assign.with({ memberId: "member_1" })} />
        <MenuSeparator />
        <MenuItem type="copy" label="Copy id" copy="pr_1" />
      </Menu>
    </Actions>
    <Footer>
      <Text muted>Updated just now</Text>
    </Footer>
  </Block>
));

const render = (spec: BlockSpec, state: unknown = { status: "open" }) =>
  renderBlockTree({
    block: spec,
    props: { title: "Review tab" },
    state,
    env: {},
    config: undefined,
  });

describe("block catalog rendering", () => {
  it.effect("renders every catalog component into a tree the block validator accepts", () =>
    Effect.gen(function* () {
      const { actions, tree } = yield* render(Kitchen["~spec"]);
      expect(yield* blockTreeIssues(tree)).toBe("valid");
      expect(tree.attrs).toEqual({ catalog: 1, summary: "Review tab is open" });
      expect(actions).toEqual({
        a0: { name: "assign", args: { memberId: "member_1" } },
        a1: { name: "search-projects" },
        a2: { name: "reject" },
        a3: { name: "approve" },
      });
    }),
  );

  it.effect("wraps loose text into text and prose nodes and flattens catalog headings", () =>
    Effect.gen(function* () {
      const Loose = defineBlock({
        type: "loose",
        props: z.object({ title: z.string() }),
        state: z.object({}),
        initialState: {},
      }).render((props) => (
        <Block summary="Loose">
          Hello <Bold>{props.title}</Bold>
          <Paragraph>A paragraph</Paragraph>
          <Prose>
            Inline prose
            <Heading>Title</Heading>
          </Prose>
        </Block>
      ));
      const { tree } = yield* render(Loose["~spec"], {});

      expect(tree.content).toEqual([
        {
          type: "uiText",
          content: [
            { type: "text", text: "Hello " },
            { type: "text", text: "Review tab", marks: [{ type: "bold" }] },
          ],
        },
        {
          type: "uiProse",
          content: [{ type: "paragraph", content: [{ type: "text", text: "A paragraph" }] }],
        },
        {
          type: "uiProse",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Inline prose" }] },
            { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
          ],
        },
      ]);
      expect(yield* blockTreeIssues(tree)).toBe("valid");
    }),
  );

  it.effect("rejects audience on a button inside a row with the validator's message", () =>
    Effect.gen(function* () {
      const Misplaced = defineBlock({
        type: "misplaced",
        props: z.object({}),
        state: z.object({ status }),
        initialState: { status: "open" },
        actions: { approve },
      }).render((_props, { actions }) => (
        <Block summary="Misplaced">
          <Row>
            <Text>Ready</Text>
            <Button label="Approve" action={actions.approve} audience="creator" />
          </Row>
        </Block>
      ));
      const error = yield* render(Misplaced["~spec"]).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidAttributesError",
        attribute: "audience",
        message:
          "A <Button> can't have its own audience here. Put the audience on the <Row> that holds it.",
      });
    }),
  );

  it.effect("keeps audience on flow nodes and on single zone buttons and menus", () =>
    Effect.gen(function* () {
      const Audiences = defineBlock({
        type: "audiences",
        props: z.object({}),
        state: z.object({ status }),
        initialState: { status: "open" },
        actions: { approve },
      }).render((_props, { actions }) => (
        <Block summary="Audiences">
          <Text audience={{ members: ["member_1"] }}>Members only</Text>
          <Actions>
            <Button type="link" label="Open" href="https://example.com/pr/1" />
            <Button label="Approve" action={actions.approve} audience="admins" />
            <Menu label="More" audience="creator">
              <MenuItem type="copy" label="Copy id" copy="pr_1" />
            </Menu>
          </Actions>
        </Block>
      ));
      const { tree } = yield* render(Audiences["~spec"]);

      expect(tree.content).toMatchObject([
        { type: "uiText", attrs: { audience: { kind: "members", memberIds: ["member_1"] } } },
        {
          type: "uiActions",
          content: [
            { type: "uiButton", attrs: { label: "Open" } },
            {
              type: "uiButton",
              attrs: { label: "Approve", audience: { kind: "roles", roles: ["owner", "admin"] } },
            },
            { type: "uiMenu", attrs: { label: "More", audience: { kind: "creator" } } },
          ],
        },
      ]);
      expect(yield* blockTreeIssues(tree)).toBe("valid");
    }),
  );

  it.effect("writes the destructive intent from the action and keeps the confirm", () =>
    Effect.gen(function* () {
      const Destructive = defineBlock({
        type: "destructive",
        props: z.object({}),
        state: z.object({ status }),
        initialState: { status: "open" },
        actions: { approve, archive },
      }).render((_props, { actions }) => (
        <Block summary="Destructive">
          <Text>Release 42</Text>
          <Actions>
            <Button label="Approve" action={actions.approve} />
            <Button label="Archive" action={actions.archive} confirm={{ title: "Archive it?" }} />
            <Menu label="More">
              <MenuItem
                label="Archive now"
                action={actions.archive}
                confirm={{ title: "Archive now?", body: "This can't be undone." }}
              />
            </Menu>
          </Actions>
        </Block>
      ));
      const { tree } = yield* render(Destructive["~spec"]);

      expect(tree.content[1]).toMatchObject({
        type: "uiActions",
        content: [
          { type: "uiButton", attrs: { label: "Approve" } },
          {
            type: "uiButton",
            attrs: { label: "Archive", intent: "destructive", confirm: { title: "Archive it?" } },
          },
          {
            type: "uiMenu",
            content: [{ type: "uiMenuItem", attrs: { intent: "destructive" } }],
          },
        ],
      });
      expect(tree).toMatchObject({
        content: [
          expect.anything(),
          {
            content: [
              { attrs: expect.not.objectContaining({ intent: expect.anything() }) },
              expect.anything(),
              expect.anything(),
            ],
          },
        ],
      });
      expect(yield* blockTreeIssues(tree)).toBe("valid");
    }),
  );

  it.effect("always ends a form with its submit zone", () =>
    Effect.gen(function* () {
      const Request = defineBlock({
        type: "request",
        props: z.object({}),
        state: z.object({}),
        initialState: {},
        actions: { reject },
      }).render((_props, { actions }) => (
        <Block summary="Request">
          <Form action={actions.reject} submitLabel="Send">
            {(fields) => <TextInput field={fields.reason} label="Reason" />}
          </Form>
        </Block>
      ));
      const { tree } = yield* render(Request["~spec"], {});

      expect(tree).toMatchObject({
        content: [
          {
            type: "uiForm",
            content: [
              expect.objectContaining({ type: "uiTextInput" }),
              {
                type: "uiActions",
                content: [{ type: "uiButton", attrs: { buttonType: "submit", label: "Send" } }],
              },
            ],
          },
        ],
      });
    }),
  );

  it.effect("rejects blocks nested in blocks and views that do not return one Block", () =>
    Effect.gen(function* () {
      const Inner = defineBlock({
        type: "inner",
        props: z.object({}),
        state: z.object({}),
        initialState: {},
      }).render(() => <Block summary="Inner" />);
      const Outer = defineBlock({
        type: "outer",
        props: z.object({}),
        state: z.object({}),
        initialState: {},
      }).render(() => (
        <Block summary="Outer">
          <Inner />
        </Block>
      ));
      const Bare = defineBlock({
        type: "bare",
        props: z.object({}),
        state: z.object({}),
        initialState: {},
      }).render(() => <Text>Not a block</Text>);

      expect(yield* render(Outer["~spec"], {}).pipe(Effect.flip)).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        constraint: "excluded-child",
      });
      expect(yield* render(Bare["~spec"], {}).pipe(Effect.flip)).toMatchObject({
        _tag: "ReintersectAppViewInvalidError",
        blockType: "bare",
      });
    }),
  );

  it.effect("reports a throwing view as a component error named after the block", () =>
    Effect.gen(function* () {
      const Broken = defineBlock({
        type: "broken",
        props: z.object({}),
        state: z.object({}),
        initialState: {},
      }).render(() => Promise.reject(new Error("secret detail")));
      const error = yield* render(Broken["~spec"], {}).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentComponentError",
        component: "broken",
        reason: "rejected",
        message: 'Component "broken" rejected.',
      });
    }),
  );
});

import type {
  CallSummary,
  CallSummaryClaim,
  CallSummaryFigure,
  CallSummaryItem,
  CallSummaryNextStep,
  CallSummaryTopic,
} from "@reintersect/calls";
import type { CounterpartRef } from "#calls/counterparts/types";
import type { FigureRelationOptions } from "#memory/callMirrorProvenance";
import type { MirrorContext } from "#memory/types";
import {
  COUNTERPART_FACT_TAG,
  COUNTERPART_PROMISE_TAG,
  TOLD_COUNTERPART_TAG,
} from "@reintersect/agent-memory";
import { callSummaryHandleSide } from "@reintersect/calls";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import {
  callProvenance,
  citedSegment,
  companyEntity,
  dueAtOf,
  entityWrite,
  entityWrites,
  figureRelation,
  mirrorWrite,
  STATED_RELATION,
  WAS_TOLD_RELATION,
} from "#memory/callMirrorProvenance";
import {
  counterpartFactText,
  counterpartPromiseText,
  promiserLabel,
  toldCounterpartText,
} from "#memory/callMirrorText";

type Statement = CallSummaryClaim | CallSummaryFigure;

interface TopicStatement {
  readonly statement: Statement;
  readonly topic: CallSummaryTopic;
}

const isStatement = (item: CallSummaryItem): item is Statement =>
  item._tag === "figure" || item._tag === "claim";

const ownerOf = (handle: string | null, context: MirrorContext) =>
  Option.flatMap(Option.fromNullable(handle), (value) => HashMap.get(context.owners, value));

const ownerName = (handle: string | null, context: MirrorContext) =>
  Option.flatMap(ownerOf(handle, context), ({ name }) => Option.fromNullable(name));

const isInternalGuest = (handle: string | null, context: MirrorContext) =>
  Option.exists(ownerOf(handle, context), ({ participantId }) =>
    HashSet.has(context.counterparts.internalParticipantIds, participantId),
  );

export const isTheirs = (handle: string | null, context: MirrorContext) =>
  callSummaryHandleSide(handle) === "them" && !isInternalGuest(handle, context);

const companyOf = (handle: string | null, context: MirrorContext) =>
  pipe(
    ownerOf(handle, context),
    Option.flatMap(({ participantId }) =>
      HashMap.get(context.counterparts.byParticipant, participantId),
    ),
    Option.orElse(() => context.counterparts.primary),
  );

const personEntity = (handle: string | null, context: MirrorContext) =>
  Option.flatMap(ownerName(handle, context), (name) => entityWrite(name, "person"));

const topicEntity = ({ statement, topic }: TopicStatement) =>
  entityWrite(statement._tag === "figure" ? statement.label : topic.title, "other");

interface StatementRelationsOptions extends Omit<FigureRelationOptions, "label"> {
  readonly statement: Statement;
}

const statementRelations = ({ company, relation, statement }: StatementRelationsOptions) =>
  statement._tag === "figure"
    ? Option.toArray(figureRelation({ company, label: statement.label, relation }))
    : [];

const promiseWrite = (step: CallSummaryNextStep, context: MirrorContext) => {
  const person = ownerName(step.owner, context);
  const company = companyOf(step.owner, context);

  return mirrorWrite({
    aboutMemberId: null,
    context,
    dueAt: dueAtOf(step.due),
    entities: entityWrites([personEntity(step.owner, context), Option.map(company, companyEntity)]),
    kind: "commitment",
    provenance: callProvenance({
      authorMemberId: null,
      context,
      segment: citedSegment(step.cites, context),
    }),
    relations: [],
    salience: "useful",
    tag: COUNTERPART_PROMISE_TAG,
    text: counterpartPromiseText({
      promiser: promiserLabel({ company: Option.map(company, ({ name }) => name), person }),
      properNouns: context.properNouns,
      step: step.text,
    }),
  });
};

const factWrite = (entry: TopicStatement, context: MirrorContext) => {
  const { statement } = entry;

  return Option.map(companyOf(statement.statedBy, context), (company) =>
    mirrorWrite({
      aboutMemberId: null,
      context,
      dueAt: null,
      entities: entityWrites([
        Option.some(companyEntity(company)),
        personEntity(statement.statedBy, context),
        topicEntity(entry),
      ]),
      kind: "knowledge",
      provenance: callProvenance({
        authorMemberId: null,
        context,
        segment: citedSegment(statement.cites, context),
      }),
      relations: statementRelations({ company, relation: STATED_RELATION, statement }),
      salience: "useful",
      tag: COUNTERPART_FACT_TAG,
      text: counterpartFactText({
        company: company.name,
        properNouns: context.properNouns,
        statement,
      }),
    }),
  );
};

const toldWrite = (entry: TopicStatement, company: CounterpartRef, context: MirrorContext) => {
  const { statement } = entry;

  return mirrorWrite({
    aboutMemberId: null,
    context,
    dueAt: null,
    entities: entityWrites([Option.some(companyEntity(company)), topicEntity(entry)]),
    kind: "knowledge",
    provenance: callProvenance({
      authorMemberId: Option.getOrNull(
        Option.flatMap(ownerOf(statement.statedBy, context), ({ memberId }) =>
          Option.fromNullable(memberId),
        ),
      ),
      context,
      segment: citedSegment(statement.cites, context),
    }),
    relations: statementRelations({ company, relation: WAS_TOLD_RELATION, statement }),
    salience: "useful",
    tag: TOLD_COUNTERPART_TAG,
    text: toldCounterpartText({
      company: company.name,
      properNouns: context.properNouns,
      statement,
    }),
  });
};

const topicStatements = (summary: CallSummary) =>
  Array.flatMap(summary.topics, (topic) =>
    pipe(
      topic.items,
      Array.filter(isStatement),
      Array.map((statement): TopicStatement => ({ statement, topic })),
    ),
  );

const statementWrites = (entry: TopicStatement, context: MirrorContext) => {
  const { statedBy } = entry.statement;

  if (isTheirs(statedBy, context)) return Option.toArray(factWrite(entry, context));

  return callSummaryHandleSide(statedBy) === "us"
    ? Array.map(context.counterparts.all, (company) => toldWrite(entry, company, context))
    : [];
};

export const counterpartWrites = (summary: CallSummary, context: MirrorContext) => [
  ...pipe(
    summary.nextSteps,
    Array.filter(({ owner }) => isTheirs(owner, context)),
    Array.map((step) => promiseWrite(step, context)),
  ),
  ...Array.flatMap(topicStatements(summary), (entry) => statementWrites(entry, context)),
];

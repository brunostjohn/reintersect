import {
  CHART_DONUT_MAX_POINTS,
  CHART_MAX_POINTS,
  CHART_MAX_SERIES,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { MAX_REPLY_BLOCKS, MAX_REPLY_CARDS } from "#circleAgent/visualReply/tags";

const WHEN_TO_USE =
  "Write prose first, always: open with a sentence or two in your own voice, and let a block support what you say, never stand in for it. Add one only when the data has shape. Three or more numbers go in <Stats>, a series over time in a <Chart>, three or more rows with two or more attributes in a markdown table, a Decision, conversation or call worth opening in a <Card>, and someone's exact words in a <Quote>. A single fact never gets a block.";

const TAG_LINES = [
  '- <Card href="permalink" /> for a Decision, conversation, call or chat you read in this turn.',
  '- <Quote call="callId" segment="s12" />, or segments="s3-s5", for words from a call transcript, and <Quote message="messageId" /> for a message you read in this turn.',
  `- <Chart type="line" title="…" summary="…"><Series name="…"><Point label="…" value={12} /></Series></Chart>, where type is bar, line, area or donut. A chart needs a title and up to ${CHART_MAX_SERIES} series of ${CHART_MAX_POINTS} points with the same labels, and a donut has one series of at most ${CHART_DONUT_MAX_POINTS} slices.`,
  '- <Stats summary="…"><Stat label="…" value={0.42} format="percent" /></Stats>, where a Stat can also take unit, delta and goodWhen (up or down).',
  '- <Facts summary="…"><Fact label="…">text</Fact></Facts>.',
  '- <Callout tone="warning" summary="…">text</Callout>, where tone is info, success, warning or danger.',
  '- <Steps summary="…"><Step state="done">text</Step></Steps>, where state is done, active or todo.',
  '- <Items summary="…"><Item href="https://…" description="…">title</Item></Items>.',
];

const VALUE_RULES = `Every block needs a summary, one plain sentence that stands in for it where blocks can't show. Values are plain numbers: a percent is a fraction (0.42 for 42%), a duration is in milliseconds, and format is number, percent, currency, duration or bytes. Use at most ${MAX_REPLY_BLOCKS} blocks and ${MAX_REPLY_CARDS} cards in one message.`;

export const visualReplySection = () =>
  [WHEN_TO_USE, ["The tags:", ...TAG_LINES].join("\n"), VALUE_RULES].join("\n\n");

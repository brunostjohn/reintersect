import { Option } from "effect";
import { when } from "./promptSections";
import { REQUEST_VIDEO_KEYFRAMES } from "./requestImages";

const MESSAGE_SHAPE =
  'Each message in the material starts with a header line: ### Name (kind) at time, then "edited" and a time when it was changed, then its id in parentheses and, for an inline reply, who it answers with a short excerpt. Its text follows, then a Reactions line and any ↳ notes. A paragraph that is only … means the message was cut short. Tags stand for what people attached, linked or quoted:';

const TAG_LINES = [
  '- <Reference kind="…" title="…" status="…" url="…" /> is a linked item with its current title and status. access="none" means you can\'t see it, and stale="true" means its details are as they were stored and may be out of date.',
  '- <AppBlock app="…" type="…" title="…"> holds a block an app posted, with its current text.',
  '- <AgentBlock kind="…" title="…" status="…" result="…" /> is a run, Decision or chat that Reintersect started.',
  '- <Poll id="…"> holds the question, then each option with its votes and who voted.',
  '- <Image assetId="…" />, <Video assetId="…" duration="…" status="…" transcript="…" /> and <FileDownload attachmentId="…" label="…" mime="…" size="…" pages="…"> with the file\'s summary are attachments. <AssetRef assetId="…" time="…" /> points at a moment in a video, in seconds.',
  '- <Quote kind="…" from="…" message="…"> holds words someone else wrote or said, so they belong to the person in from and not to the message\'s author.',
  '- <Mention type="person" id="…" label="…" /> names a person.',
];

const ATTACHMENT_READING =
  "Images attached to the request also come to you directly when your model can view them. If an answer depends on an attachment you can't already see, call ViewAsset with its id before answering. Use FindInAsset and ranged ViewAsset reads for long documents, and RenderAssetPage for figures, tables or scans that extracted text misses. Don't guess an attachment's contents from its name, and don't claim you can't see it without trying ViewAsset. If a read fails, say what couldn't be read instead of guessing.";

export const materialGrammarSection = () =>
  [[MESSAGE_SHAPE, ...TAG_LINES].join("\n"), ATTACHMENT_READING].join("\n\n");

export const CIRCLE_VIDEO_COME_BACK =
  "If this check back says a video you were waiting for has finished processing, look at it with ViewAsset and answer the original question instead of nudging.";

export const DM_VIDEO_COME_BACK =
  "When the message has a Why you're back section, the video you were waiting for has finished processing: look at it with ViewAsset and answer the original request.";

interface VideoSectionOptions {
  readonly requestFrames: boolean;
  readonly comeBack: Option.Option<string>;
}

export const videoSection = ({ requestFrames, comeBack }: VideoSectionOptions) =>
  [
    'When a <Video status="processing"> matters to the answer, call WaitForVideo with its assetId and do what the note in its result says.',
    ...when(
      requestFrames,
      `Each video attached to the request also brings up to ${REQUEST_VIDEO_KEYFRAMES} still frames, which come as unlabeled images after the request's own images.`,
    ),
    ...Option.toArray(comeBack),
  ].join(" ");

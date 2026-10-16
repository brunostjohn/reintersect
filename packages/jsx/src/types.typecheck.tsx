/** @jsxImportSource @reintersect/jsx */

import type { Effect } from "effect";
import {
  Blockquote,
  Bold,
  CustomEmoji,
  Document,
  File,
  Image,
  ListItem,
  Mention,
  OrderedList,
  Paragraph,
  Quote,
  Reference,
  type ReintersectComponent,
  type ReintersectElement,
  type RenderReintersectOptions,
  Table,
  TableCell,
  TableRow,
  UnorderedList,
  Video,
  VideoMoment,
} from "@reintersect/jsx";
import { jsx } from "@reintersect/jsx/jsx-runtime";

interface GreetingProps {
  readonly name: string;
}

declare const AsyncGreeting: (props: GreetingProps) => Promise<ReintersectElement>;
declare const EffectGreeting: (props: GreetingProps) => Effect.Effect<ReintersectElement>;
declare const InvalidResult: () => { readonly nope: true };

const TypedAsyncGreeting: ReintersectComponent<GreetingProps> = AsyncGreeting;

<Document>
  hello <Bold>world</Bold>
</Document>;
<Blockquote>{1}</Blockquote>;
<UnorderedList>
  <ListItem>hello</ListItem>
</UnorderedList>;
<Image assetId="asset-id" alt="A graph" />;
<File name="notes.txt" source={new Uint8Array([1])} type="text/plain" />;
<Mention id="circle-id" type="circle" />;
<Mention slug="all-hands" type="circle" />;
<Mention id="person-id" type="person" />;
<Mention id="conversation-id" type="conversation" />;
<AsyncGreeting name="Ada" />;
<EffectGreeting name="Ada" />;
<Video assetId="video-id" />;
<VideoMoment assetId="video-id" label="Demo" timeMs={1000} />;
<CustomEmoji id="emoji-id" name="shipit" />;
<Reference display="block" identifier="app:ticket:1" provider="integration" url="https://x.dev" />;
<Quote
  anchor={{ exact: "Ship it", prefix: "", start: 0, suffix: "" }}
  source={{
    id: "call-id",
    kind: "callSummary",
    postId: "post-id",
    target: { _tag: "overview" },
    teamSlug: "a",
  }}
>
  <Paragraph>Ship it</Paragraph>
</Quote>;
<Table>
  <TableRow>
    <TableCell align="center" colspan={2}>
      cell
    </TableCell>
  </TableRow>
</Table>;

const permissiveRenderOptions = {} satisfies RenderReintersectOptions;
const strictRenderOptions = { strict: true } satisfies RenderReintersectOptions;

// @ts-expect-error Document requires children.
<Document />;
// @ts-expect-error Blockquote requires children.
<Blockquote />;
// @ts-expect-error ListItem requires children.
<ListItem />;
// @ts-expect-error List containers remain structural and reject primitive children.
<UnorderedList>nope</UnorderedList>;
// @ts-expect-error Ordered lists remain structural and reject primitive children.
<OrderedList>nope</OrderedList>;
// @ts-expect-error Source assets require an explicit MIME type.
<Image name="graph.png" source={new Uint8Array([1])} />;
// @ts-expect-error Source and existing-asset branches cannot be mixed.
<File assetId="asset-id" name="notes.txt" source={new Uint8Array([1])} type="text/plain" />;
// @ts-expect-error Person mentions are ID-only.
<Mention slug="person-slug" type="person" />;
// @ts-expect-error Conversation mentions are ID-only.
<Mention slug="conversation-slug" type="conversation" />;
// @ts-expect-error Mentions require exactly one reference.
<Mention id="circle-id" slug="all-hands" type="circle" />;
// @ts-expect-error Mentions require an ID or circle slug.
<Mention type="circle" />;
// @ts-expect-error Intrinsic runtime calls are not public API.
jsx("div", {});
// @ts-expect-error Components must return Reintersect content, a Promise of it, or an Effect of it.
<InvalidResult />;
// @ts-expect-error Async components still check their props.
<AsyncGreeting />;
// @ts-expect-error Reference providers are a closed set.
<Reference identifier="x" provider="jira" url="https://x.dev" />;
// @ts-expect-error Tables remain structural and reject primitive children.
<Table>nope</Table>;
// @ts-expect-error Cell alignment is a closed set.
<TableCell align="justify">cell</TableCell>;
// @ts-expect-error Quotes require a source and anchor.
<Quote>quoted</Quote>;

void permissiveRenderOptions;
void strictRenderOptions;
void TypedAsyncGreeting;

/** @jsxImportSource @reintersect/jsx */

import {
  Blockquote,
  Bold,
  Document,
  File,
  Image,
  ListItem,
  Mention,
  OrderedList,
  type RenderReintersectOptions,
  UnorderedList,
} from "@reintersect/jsx";
import { jsx } from "@reintersect/jsx/jsx-runtime";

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

void permissiveRenderOptions;
void strictRenderOptions;

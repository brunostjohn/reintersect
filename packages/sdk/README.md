# `@reintersect/sdk`

The official TypeScript SDK for Reintersect. Use it to read Reintersect, write rich reply content
with JSX, and create or update replies. The default entrypoint is an async client that returns
discriminated `{ data, error }` results. Applications that already use Effect can use the
Effect-native client from `@reintersect/sdk/effect`.

The package also ships the full document JSX surface, API response types, schemas, and semantic
errors. The async entrypoint bundles its Effect runtime dependencies, so most applications only
install `@reintersect/sdk`.

> [!IMPORTANT]
> Pick one SDK family for the whole application: `@reintersect/sdk` for async imports and JSX, or
> `@reintersect/sdk/effect` for Effect imports and JSX. Values and components from one family don't
> work with the other, by design.

- [Since 0.4.0: apps, the CLI and the testing kit](#since-040-apps-the-cli-and-the-testing-kit)
- [Install](#install)
- [Configure TypeScript JSX](#configure-typescript-jsx)
- [Quick start](#quick-start)
- [Async and Effect clients](#async-and-effect-clients)
- [Client operations](#client-operations)
- [Create and edit replies](#create-and-edit-replies)
- [JSX component reference](#jsx-component-reference)
- [Files and downloads](#files-and-downloads)
- [Cancellation and cleanup](#cancellation-and-cleanup)
- [Semantic errors](#semantic-errors)
- [Public response types and schemas](#public-response-types-and-schemas)
- [Package entrypoints](#package-entrypoints)

## Since 0.4.0: apps, the CLI and the testing kit

Version 0.4.0 adds what you need to build Reintersect apps. The developer docs cover each piece.

- `@reintersect/sdk/app` defines blocks, actions, references, events, message actions, routes and
  MCP servers, and `createReintersectApp` composes them. `@reintersect/sdk/components` is the block
  component catalog, `@reintersect/sdk/recipes` has ready-made block factories, and
  `@reintersect/sdk/mcp` verifies tokens that Reintersect signed. The Effect versions are
  `@reintersect/sdk/effect/app` and `@reintersect/sdk/effect/recipes`.
- The app client, `createReintersectClient(app, { installId })`, calls the API as an installed app
  and is typed by the app's scopes and blocks. On the Effect entry it's `ReintersectAppClient.make`.
  `renderPayload` renders JSX to the exact JSON the API accepts.
- The `reintersect` CLI signs you in (`login`) and runs apps locally with live deliveries (`dev`).
  It also checks (`check`), bundles (`build`) and deploys (`deploy`) them, manages environment
  variables (`env`) and shows hosted logs (`logs`). It loads the optional peers `esbuild` and
  `miniflare` only when it needs them.
- The testing kits, `@reintersect/sdk/testing` for Promise code and `@reintersect/sdk/effect/testing`
  for `@effect/vitest`, run an app against an in-memory Reintersect host.

Start a new app with `npm create reintersect@latest`.

## Install

```sh
pnpm add @reintersect/sdk
```

Create a read-write API key in **Settings → Developer → API keys**, then give it to your
server-side application as `REINTERSECT_API_KEY`. Don't ship a Reintersect API key in public
browser code.

Effect applications also install the optional peers used by `@reintersect/sdk/effect`:

```sh
pnpm add @reintersect/sdk @effect/platform effect
```

## Configure TypeScript JSX

Async applications use the root package for the automatic JSX transform:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@reintersect/sdk"
  }
}
```

For a single file, use a pragma instead:

```tsx
/** @jsxImportSource @reintersect/sdk */
```

Effect applications point it at the Effect entrypoint instead:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@reintersect/sdk/effect"
  }
}
```

```tsx
/** @jsxImportSource @reintersect/sdk/effect */
```

## Quick start

### Async client

```tsx
/** @jsxImportSource @reintersect/sdk */

import { Bold, Mention, createReintersectClient } from "@reintersect/sdk";

await using reintersect = createReintersectClient();

const { data, error } = await reintersect.replies.create({
  conversationId,
  content: (
    <>
      Hello <Bold>world</Bold>! Thanks <Mention type="person" id={memberId} />.
    </>
  ),
});

if (error) {
  console.error(error._tag, error.message, error.path);
} else {
  console.log(data.id);
}
```

The client returns expected document, SDK, network, and API failures as `{ data: null, error }`
and successes as `{ data, error: null }`. Caller cancellation and unexpected defects reject the
Promise.

### Effect client

```tsx
/** @jsxImportSource @reintersect/sdk/effect */

import { Bold, Mention, Reintersect, ReintersectClient } from "@reintersect/sdk/effect";
import { Effect } from "effect";

const program = Effect.gen(function* () {
  const reintersect = yield* Reintersect;

  return yield* reintersect.replies.create({
    conversationId,
    content: (
      <>
        Hello <Bold>world</Bold>! Thanks <Mention type="person" id={memberId} />.
      </>
    ),
  });
});

const reply = await Effect.runPromise(
  program.pipe(Effect.provide(ReintersectClient.layerConfig())),
);
```

`layerConfig()` reads `REINTERSECT_API_KEY`, optionally reads `REINTERSECT_BASE_URL`, and uses the
global Fetch implementation. Effect callers get ordinary typed effects, so fiber interruption,
schedules, tracing, and error operators work as usual.

## Async and Effect clients

Both clients expose the same resource namespaces and decode the same response schemas. Request
objects are strict: the client rejects unknown keys before it sends the request. Successful
responses are forward compatible: the client strips object properties it doesn't know, recursively,
including from page items and nested authors. Missing fields, invalid values in known fields,
unknown values for closed literals, and malformed JSON still fail as invalid responses.

| Concern | Async client | Effect client |
| --- | --- | --- |
| Import | `@reintersect/sdk` | `@reintersect/sdk/effect` |
| Construct | `createReintersectClient()` | `ReintersectClient.layer()` or `.layerConfig()` |
| Access | returned client object | `yield* Reintersect` |
| Success | `{ data, error: null }` | Effect success channel |
| Expected failure | `{ data: null, error }` | typed Effect error channel |
| Cancellation | pass `{ signal }`; rejection is `AbortError` | interrupt the fiber |
| Cleanup | `close()` or `await using` | layer scope |
| Composition | ordinary `async`/`await` | Effect operators and layers |
| Effect packages | bundled | optional peers supplied by the application |

### Plain configuration

`createReintersectClient()` accepts plain values:

```ts
import { createReintersectClient } from "@reintersect/sdk";

const options = {
  apiKey: "rei_…",
  baseUrl: "https://api.reintersect.com",
  fetch: customFetch,
};

const client = createReintersectClient(options);
```

`ReintersectClient.layer()` accepts the same values from the Effect entrypoint:

```ts
import { ReintersectClient } from "@reintersect/sdk/effect";

const layer = ReintersectClient.layer(options);
```

| Option | Fallback |
| --- | --- |
| `apiKey` | `REINTERSECT_API_KEY` in Node-like environments |
| `baseUrl` | `REINTERSECT_BASE_URL`, then `https://api.reintersect.com` |
| `fetch` | `globalThis.fetch` |

Missing keys, missing Fetch support, and malformed base URLs are semantic configuration errors.
The async client throws them as soon as you construct it. The Effect layer fails with them while
it's being built.

### Effect Config

Use `layerConfig()` when you want configuration to stay in Effect:

```ts
import { ReintersectClient } from "@reintersect/sdk/effect";
import { Config, Effect } from "effect";

const layer = ReintersectClient.layerConfig({
  apiKey: Config.redacted("REINTERSECT_API_KEY"),
  baseUrl: Config.string("REINTERSECT_BASE_URL"),
});

await Effect.runPromise(program.pipe(Effect.provide(layer)));
```

## Client operations

| Namespace | Method | Input | Result |
| --- | --- | --- | --- |
| `identity` | `whoami()` | none | API-key identity and access |
| `circles` | `list()` | `{ cursor?, limit? }` | circle page |
| `circles` | `get()` | `{ slug }` | circle |
| `conversations` | `list()` | `{ slug, cursor?, limit? }` | conversation-summary page |
| `conversations` | `get()` | `{ conversationId }` | conversation with content |
| `replies` | `list()` | `{ conversationId, cursor?, limit? }` | top-level reply page |
| `replies` | `listSubreplies()` | `{ replyId, cursor?, limit? }` | direct subreply page |
| `replies` | `get()` | `{ replyId }` | reply |
| `replies` | `create()` | `{ conversationId, content, parentReplyId? }` | created reply |
| `replies` | `update()` | `{ replyId, content }` | updated reply |
| `files` | `get()` | `{ fileId }` | file metadata and fresh URL |
| `files` | `download()` | `{ fileId }` | `{ file, bytes: Uint8Array }` |

Async methods take a second `{ signal? }` argument, and `replies.create` and `replies.update` also
accept `strict` in it. Effect service methods return ordinary `Effect` values.

### Pagination

List operations return `{ items, nextCursor }`. The default page size is 50, and `limit` can be
anywhere from 1 to 100. `nextCursor` is `null` on the last page; otherwise, pass it back unchanged.

```ts
const firstResult = await reintersect.conversations.list({ slug: "all-hands", limit: 25 });
if (firstResult.error) throw firstResult.error;

const first = firstResult.data;
if (first.nextCursor !== null) {
  const secondResult = await reintersect.conversations.list({
    slug: "all-hands",
    cursor: first.nextCursor,
    limit: 25,
  });
  if (secondResult.error) throw secondResult.error;
}
```

The SDK decodes response timestamps such as `createdAt`, `updatedAt`, and `downloadUrlExpiresAt` to
JavaScript `Date` values.

## Create and edit replies

Reply mutations accept either JSX or a typed `ReintersectDocument`. JSX is the easier one to write:

```tsx
const createdResult = await reintersect.replies.create({
  conversationId,
  content: <>A concise reply with <Bold>one important point</Bold>.</>,
});
if (createdResult.error) throw createdResult.error;

const updatedResult = await reintersect.replies.update({
  replyId: createdResult.data.id,
  content: <>A clearer replacement.</>,
});
if (updatedResult.error) throw updatedResult.error;
```

Set `parentReplyId` when you create a reply to make it a subreply. Reintersect allows one level of
subreplies, and the API returns `ReintersectApiReplyNestingLimitError` when the new reply would go
deeper.

An update replaces the reply's entire content. The SDK sends a raw `ReintersectDocument` exactly as
you pass it; the `strict` option only affects JSX.

### Automatic paragraphs

The SDK groups loose inline content into paragraphs at the root and inside `Document`,
`Blockquote`, and `ListItem`:

```tsx
const shorthand = (
  <>
    Hello <Bold>world</Bold>.
    <Blockquote>This also becomes a paragraph.</Blockquote>
  </>
);
```

Write paragraphs explicitly when you want exact boundaries:

```tsx
const explicit = (
  <Document>
    <Paragraph>First paragraph.</Paragraph>
    <Paragraph>Second paragraph.</Paragraph>
  </Document>
);
```

### Strict JSX

Pass `{ strict: true }` to require an explicit `Document` root, explicit paragraphs in block
containers, and a leading `Paragraph` in every `ListItem`.

```tsx
const content = (
  <Document>
    <Paragraph>Everything is explicit.</Paragraph>
  </Document>
);

const result = await reintersect.replies.create(
  { conversationId, content },
  { signal: controller.signal, strict: true },
);
```

The Effect client accepts the same `strict` option without `signal`; interrupt its fiber to cancel:

```ts
const reply = yield* reintersect.replies.update(
  { replyId, content },
  { strict: true },
);
```

JSX is validated before source-backed assets are uploaded or the reply request begins.

## JSX component reference

JSX components create opaque authoring values and don't render any browser UI. You can use
fragments, nested arrays, mapped arrays, nullable conditionals, strings, finite numbers, and
function components wherever the parent allows them. Lowercase HTML elements are rejected on
purpose.

### Blocks

#### `Document`

An optional explicit root, which must have meaningful content. In default mode the SDK adds a root
for you; strict mode requires this component.

```tsx
<Document>
  <Paragraph>Hello.</Paragraph>
</Document>
```

#### `Paragraph`

An explicit paragraph and paragraph boundary.

![A paragraph rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-paragraph.png)

```tsx
<Paragraph>A complete thought.</Paragraph>
```

#### `Blockquote`

An indented quotation. In default mode, inline content inside it gets wrapped in a paragraph.

![A block quotation rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-blockquote.png)

```tsx
<Blockquote>Clarity is kindness.</Blockquote>
```

#### `UnorderedList`

A bulleted list. Its children must be `ListItem` elements.

![An unordered list rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-unordered-list.png)

```tsx
<UnorderedList>
  <ListItem>First item</ListItem>
  <ListItem>Second item</ListItem>
</UnorderedList>
```

#### `OrderedList`

A numbered list. `start` defaults to `1` and must be a positive integer.

![An ordered list rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-ordered-list.png)

```tsx
<OrderedList start={3}>
  <ListItem>Third item</ListItem>
  <ListItem>Fourth item</ListItem>
</OrderedList>
```

#### `ListItem`

An item for either list type. When it starts with inline content, that content becomes its leading
paragraph. When it starts with a valid block, default mode inserts the empty leading paragraph the
item needs. Strict mode requires an explicit leading `Paragraph`.

![A list item rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-list-item.png)

```tsx
<ListItem>
  An inferred paragraph
  <UnorderedList>
    <ListItem>A nested item</ListItem>
  </UnorderedList>
</ListItem>
```

#### `Heading`

A heading with `level={1 | 2 | 3}`. The default level is `1`.

![The supported heading levels rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-heading.png)

```tsx
<Heading level={2}>Implementation notes</Heading>
```

#### `CodeBlock`

A plain-text block with an optional supported language. `language` is statically typed as
`ReintersectCodeBlockLanguage` and checked again at runtime. Elements and marks aren't valid
children.

![A highlighted code block rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-code-block.png)

```tsx
<CodeBlock language="typescript">{"const answer = 42;"}</CodeBlock>
```

Use `ReintersectCodeBlockLanguages` to inspect the generated catalog at runtime.

#### `HorizontalRule`

A thematic divider with no children.

![A horizontal rule rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-horizontal-rule.png)

```tsx
<HorizontalRule />
```

### Inline elements

#### `HardBreak`

A line break that doesn't end the surrounding paragraph.

![A hard line break rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-hard-break.png)

```tsx
<Paragraph>
  First line
  <HardBreak />
  Second line
</Paragraph>
```

#### `Emoji`

An emoji selected by its canonical `ReintersectEmojiName`.

![An emoji rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-emoji.png)

```tsx
<Emoji name="sparkles" />
```

Use `ReintersectEmojiNames` to inspect the generated catalog at runtime.

#### `Mention`

A reference to a person, circle, or conversation. Every type accepts an `id`, and circles can use an
exact, case-sensitive slug instead. Pass exactly one of the two.

![Person, circle, and conversation mentions rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-mention.png)

```tsx
<Mention type="person" id={memberId} />
<Mention type="circle" id={circleId} />
<Mention type="circle" slug="all-hands" />
<Mention type="conversation" id={conversationId} />
```

A circle slug is 1 to 128 ASCII letters, digits, `_`, or `-`, and it isn't trimmed or normalized.
The API resolves the slug, and the replies it returns carry the circle's canonical ID.

### Assets

A source-backed asset needs `source`, `name`, and a `type` from the generated `ReintersectMimeType`
catalog. `source` can be a `Uint8Array`, `ArrayBuffer`, or `Blob`. A Node.js `Buffer` works too,
because it extends `Uint8Array`. A Blob that has its own type must match `type`.

The SDK uploads source-backed assets before it creates or updates the reply. To keep an asset that's
already uploaded, for example while you edit the same reply, pass `assetId` in place of `source`,
`name`, and `type`.

#### `Image`

An uploaded image with optional alt text.

![An image rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-image.png)

```tsx
<Image
  source={bytes}
  name="architecture.png"
  type="image/png"
  alt="Architecture diagram"
/>

<Image assetId={existingImageId} alt="Architecture diagram" />
```

#### `File`

An uploaded file attachment.

![A file attachment rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-file.png)

```tsx
<File source={bytes} name="notes.txt" type="text/plain" />
<File assetId={existingFileId} />
```

Use `ReintersectMimeTypes` to inspect the accepted MIME catalog at runtime.

### Marks

Marks wrap inline content and can be nested, except where a mark below says otherwise.

#### `Bold`

![Bold text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-bold.png)

```tsx
<Bold>This is important.</Bold>
```

#### `Italic`

![Italic text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-italic.png)

```tsx
<Italic>A little emphasis goes a long way.</Italic>
```

#### `Strike`

![Struck-through text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-strike.png)

```tsx
Ship on <Strike>Friday</Strike> Thursday.
```

#### `Underline`

![Underlined text rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-underline.png)

```tsx
Remember the <Underline>important detail</Underline>.
```

#### `Code`

Inline code. It can't be combined with other marks.

![Inline code rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-code.png)

```tsx
Run <Code>pnpm typecheck</Code> before shipping.
```

#### `Link`

A safe link with a required `href` and an optional `title`. It accepts HTTP, HTTPS, email,
telephone, relative-path, query, and fragment destinations. The SDK rejects protocol-relative URLs,
backslashes, control characters, and other protocols before any request starts.

![A link rendered in Reintersect](https://developers.cdn.reintersect.com/sdk-jsx-docs/jsx-link.png)

```tsx
Visit <Link href="https://reintersect.com" title="Reintersect">Reintersect</Link>.
```

### Fragments and control flow

`Fragment` and the shorthand `<>…</>` group children without adding a document node.

`Show` picks content by JavaScript truthiness:

```tsx
<Show when={member} fallback="Anonymous">
  {(currentMember) => currentMember.displayName}
</Show>
```

`For` maps a readonly collection and supports a fallback:

```tsx
<For each={items} fallback="No items yet.">
  {(item, index) => <Paragraph>{index + 1}. {item.label}</Paragraph>}
</For>
```

Both helpers run immediately and produce transparent authoring content. They aren't reactive UI
primitives. Your own function components can return any supported JSX child.

## Files and downloads

`files.get({ fileId })` returns metadata with a short-lived `downloadUrl` and
`downloadUrlExpiresAt`. Use `files.download({ fileId })` when you need the bytes. It fetches fresh
metadata and returns:

```ts
interface ReintersectFileDownload {
  readonly file: ReintersectFile;
  readonly bytes: Uint8Array;
}
```

Normal requests time out after 30 seconds, and uploads and downloads after five minutes. A timeout
comes back as `ReintersectSdkTimeoutError`.

## Cancellation and cleanup

Async callers pass an `AbortSignal` as the second argument:

```ts
const controller = new AbortController();

const pending = reintersect.conversations.get(
  { conversationId },
  { signal: controller.signal },
);

controller.abort();
await pending; // rejects with an error whose name is "AbortError"
```

Close the async client when you're done with it:

```ts
const reintersect = createReintersectClient();

try {
  // use the client
} finally {
  await reintersect.close();
}
```

`await using` calls the same cleanup through `Symbol.asyncDispose`.

Effect callers cancel by interrupting the running fiber, and the layer's scope cleans up the client.

## Semantic errors

Every modeled failure is its own tagged error with a stable `_tag`, a human-readable `message`, and
a precise `path`. Catch the specific error you can handle instead of parsing messages.

### Async

```ts
const { data, error } = await reintersect.replies.create({ conversationId, content });

if (error) {
  switch (error._tag) {
    case "ReintersectApiCircleMentionUnavailableError":
      console.error(`No accessible circle has slug ${error.slug}.`);
      break;
    case "ReintersectDocumentUnsafeLinkError":
      console.error(`Unsafe link at ${error.path.join(".")}: ${error.href}`);
      break;
    default:
      console.error(error.message);
  }
}
```

### Effect

```ts
const reply = yield* reintersect.replies.create({ conversationId, content }).pipe(
  Effect.catchTag("ReintersectApiCircleMentionUnavailableError", (error) =>
    Effect.fail(new CircleReferenceError({ slug: error.slug, path: error.path })),
  ),
  Effect.catchTag("ReintersectDocumentUnsafeLinkError", (error) =>
    Effect.fail(new UnsafeCustomerLinkError({ href: error.href, path: error.path })),
  ),
);
```

### Error families

- `ReintersectDocument…Error` reports local JSX root, hierarchy, attribute, mention, link, emoji,
  language, number, cycle, and asset failures.
- `ReintersectSdk…Error` reports configuration, request encoding, network, timeout, response, and
  asset-preparation failures.
- `ReintersectApi…Error` reports authentication, authorization, request, resource, document,
  asset, rate-limit, and service failures returned by Reintersect. An unrecognized non-success
  response becomes `ReintersectApiUnknownError`, which exposes only a generic message, empty path,
  and HTTP status.
- Operation types such as `ReintersectRepliesCreateError` combine exactly the failures that method
  can produce.

### Direct error tags

| Boundary | Direct tags |
| --- | --- |
| JSX structure | `ReintersectDocumentInvalidRootError`, `ReintersectDocumentEmptyError`, `ReintersectDocumentInvalidElementError`, `ReintersectDocumentInvalidStructureError`, `ReintersectDocumentNonFiniteNumberError`, `ReintersectDocumentCyclicChildrenError` |
| JSX attributes | `ReintersectDocumentInvalidAttributesError`, `ReintersectDocumentInvalidCodeBlockLanguageError`, `ReintersectDocumentInvalidEmojiNameError`, `ReintersectDocumentInvalidMentionError`, `ReintersectDocumentUnsafeLinkError` |
| JSX assets | `ReintersectDocumentInvalidAssetError` |
| SDK configuration | `ReintersectSdkMissingApiKeyError`, `ReintersectSdkMissingFetchError`, `ReintersectSdkInvalidConfigurationError` |
| SDK transport | `ReintersectSdkInvalidInputError`, `ReintersectSdkNetworkError`, `ReintersectSdkTimeoutError`, `ReintersectSdkInvalidResponseError` |
| SDK assets | `ReintersectSdkUnreadableAssetSourceError` |
| API authentication | `ReintersectApiKeyMissingError`, `ReintersectApiKeyInvalidError`, `ReintersectApiKeyExpiredError` |
| API authorization | `ReintersectApiInsufficientAccessError`, `ReintersectApiMemberInactiveError`, `ReintersectApiSubscriptionRequiredError` |
| API requests | `ReintersectApiInvalidRequestError`, `ReintersectApiInvalidCursorError`, `ReintersectApiRateLimitExceededError` |
| API resources | `ReintersectApiCircleNotFoundError`, `ReintersectApiConversationNotFoundError`, `ReintersectApiReplyNotFoundError`, `ReintersectApiFileNotFoundError`, `ReintersectApiReplyNotOwnedError`, `ReintersectApiReplyNestingLimitError` |
| API documents | `ReintersectApiInvalidDocumentError`, `ReintersectApiMentionUnavailableError`, `ReintersectApiCircleMentionUnavailableError`, `ReintersectApiInvalidEmojiNameError`, `ReintersectApiUnsafeLinkError`, `ReintersectApiInvalidAssetReferenceError` |
| API assets | `ReintersectApiInvalidAssetNameError`, `ReintersectApiInvalidAssetMimeTypeError`, `ReintersectApiEmptyAssetError`, `ReintersectApiUploadFailedError` |
| API services | `ReintersectApiInternalServerError`, `ReintersectApiServiceUnavailableError`, `ReintersectApiUnknownError` |

The SDK also exports runtime schema unions for validation and matching:

| Family | Runtime unions |
| --- | --- |
| JSX | `ReintersectDocumentStructureError`, `ReintersectDocumentAttributeError`, `ReintersectDocumentAssetError`, `ReintersectDocumentRenderError` |
| SDK | `ReintersectSdkConfigurationError`, `ReintersectSdkTransportError`, `ReintersectSdkAssetError`, `ReintersectSdkClientError` |
| API | `ReintersectApiAuthenticationError`, `ReintersectApiAuthorizationError`, `ReintersectApiRequestError`, `ReintersectApiResourceError`, `ReintersectApiDocumentError`, `ReintersectApiAssetError`, `ReintersectApiServiceError`, `ReintersectApiError` |

## Public response types and schemas

Every response type has a matching Effect Schema value, so applications can reuse the SDK contract
at their own boundaries. These schemas strip unknown object properties recursively and still
validate every known field.

| Values | Types | Schemas |
| --- | --- | --- |
| Identity | `ReintersectIdentity` | `ReintersectIdentitySchema` |
| Circle | `ReintersectCircle` | `ReintersectCircleSchema` |
| Conversation summary | `ReintersectConversationSummary` | `ReintersectConversationSummarySchema` |
| Conversation detail | `ReintersectConversation` | `ReintersectConversationSchema` |
| Reply | `ReintersectReply` | `ReintersectReplySchema` |
| File | `ReintersectFile` | `ReintersectFileSchema` |
| Public author | `ReintersectPublicAuthor` | `ReintersectPublicAuthorSchema` |
| Circle page | `ReintersectCirclePage` | `ReintersectCirclePageSchema` |
| Conversation page | `ReintersectConversationPage` | `ReintersectConversationPageSchema` |
| Reply page | `ReintersectReplyPage` | `ReintersectReplyPageSchema` |
| Structured document | `ReintersectDocument` | `ReintersectDocumentSchema` |

`ReintersectPublicAuthor.kind` is `"member"`, `"app"`, `"imported"`, `"agent"`, or `"external"`; `appStream` is `{ id, name }` for app authors and `null` otherwise, and `id` is the actor ID (the member ID for people). An `"agent"` author is Reintersect itself replying in a conversation: its `displayName` is `"Reintersect"`, and its `avatarUrl` and `appStream` are `null`.

Since 0.3.1, author kinds include `"agent"`. Code that matches exhaustively on `ReintersectPublicAuthor.kind` needs to handle it. Earlier SDK versions report a reply written by Reintersect, and any reply page that contains one, as an invalid response, so upgrade before reading conversations where Reintersect has replied.

Since 0.3.2, author kinds include `"external"`: someone who wrote from a connected Reintersect workspace or a connected Slack channel. An external author also has `workspaceName`, the organisation they wrote from. Earlier SDK versions report a connected circle's conversations and replies as an invalid response, so upgrade before reading circles that are connected.

The SDK also exports branded identifier types and their schemas for users, members, workspaces,
circles, conversations, replies, files, circle slugs, and cursors. `ReintersectApiAccess` is
`"read" | "readWrite"`. The JSON-safe raw document helpers are `ReintersectJsonValue` and
`ReintersectJsonObject`.

The SDK exports opaque `ReintersectElement` and `ReintersectDocumentInput` types, child and
component prop types, `RenderReintersectOptions`, and the generated
`ReintersectCodeBlockLanguage`, `ReintersectEmojiName`, and `ReintersectMimeType` catalogs.

## Package entrypoints

| Entrypoint | Purpose |
| --- | --- |
| `@reintersect/sdk` | self-contained async client, JSX, response schemas and types, semantic errors |
| `@reintersect/sdk/effect` | Effect-native client, JSX, schemas, types, and errors; requires the optional Effect peers |
| `@reintersect/sdk/jsx-runtime` | automatic production JSX transform |
| `@reintersect/sdk/jsx-dev-runtime` | automatic development JSX transform |
| `@reintersect/sdk/effect/jsx-runtime` | Effect-family automatic production JSX transform |
| `@reintersect/sdk/effect/jsx-dev-runtime` | Effect-family automatic development JSX transform |
| `@reintersect/sdk/app` | define and compose Reintersect apps |
| `@reintersect/sdk/components` | the block component catalog |
| `@reintersect/sdk/recipes` | ready-made block factories |
| `@reintersect/sdk/mcp` | `verifyReintersectToken` for MCP servers |
| `@reintersect/sdk/testing` | the Promise testing kit |
| `@reintersect/sdk/effect/app` | Effect versions of the app pieces and `ReintersectApp.layer` |
| `@reintersect/sdk/effect/recipes` | recipe factories for Effect apps |
| `@reintersect/sdk/effect/testing` | the `@effect/vitest` testing kit |
| `reintersect` (bin) | the CLI |

The TypeScript JSX transform picks the runtime entrypoints for you, so application code normally
imports the async client and JSX from `@reintersect/sdk`. Effect applications import their client,
components, schemas, and errors from `@reintersect/sdk/effect` and set `jsxImportSource` to
`@reintersect/sdk/effect`. Don't pass JSX elements, components, schemas, errors, or client types
between the two families.

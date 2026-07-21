# `@reintersect/sdk-playground`

Private workspace package for trying the Effect and Promise SDK clients against a running backend.

Copy the environment template and replace the API key:

```sh
cp packages/sdk-playground/.env.example packages/sdk-playground/.env
```

The playground targets `http://localhost:3000` by default. Set `REINTERSECT_BASE_URL` to use another
deployment.

Run either client from the repository root:

```sh
pnpm --filter @reintersect/sdk-playground effect
pnpm --filter @reintersect/sdk-playground promise
```

Use `effect:watch` or `promise:watch` while editing. Both entrypoints create a representative reply:
the Effect example uses inferred paragraphs, while the Promise example opts into strict rendering
with explicit paragraphs.

`src/content.tsx` contains document JSX ready for reply experiments. The renderer groups
freestanding inline content into paragraphs, while an explicit `Paragraph` remains a hard boundary:

```ts
const reply = yield* reintersect.replies.create({
  conversationId,
  content: replyContent,
});
```

Pass `strict: true` as the second argument when an experiment should require explicit paragraphs:

```ts
const reply = yield* reintersect.replies.create(
  { conversationId, content: explicitlyStructuredContent },
  { strict: true },
);
```

The Promise equivalent returns the SDK result union. Its document options sit beside `signal`:

```ts
const controller = new AbortController();
const { data, error } = await reintersect.replies.create(
  { conversationId, content: explicitlyStructuredContent },
  { signal: controller.signal, strict: true },
);
```

Strict rendering applies only to JSX. Passing a semantic document leaves that document unchanged.

Build `@reintersect/sdk` after changing its source so the playground consumes the latest package
output.

---
name: svelte5-best-practices
description: "Svelte 5 runes, snippets, SvelteKit patterns, and modern best practices for TypeScript and component development. Use when writing, reviewing, or refactoring Svelte 5 components and SvelteKit applications. Triggers on: Svelte components, runes ($state, $derived, $effect, $props, $bindable, $inspect), snippets ({#snippet}, {@render}), event handling, SvelteKit data loading, form actions, Svelte 4 to Svelte 5 migration, store to rune migration, slots to snippets migration, TypeScript props typing, generic components, SSR state isolation, performance optimization, or component testing."
license: MIT
metadata:
  author: ejirocodes
  version: '1.0.0'
---

# Svelte 5 Best Practices

## Quick Reference

| Topic | When to Use | Reference |
|-------|-------------|-----------|
| **Runes** | $state, $derived, $effect, $props, $bindable, $inspect | [runes.md](references/runes.md) |
| **Snippets** | Replacing slots, {#snippet}, {@render} | [snippets.md](references/snippets.md) |
| **Events** | onclick handlers, callback props, context API | [events.md](references/events.md) |
| **TypeScript** | Props typing, generic components | [typescript.md](references/typescript.md) |
| **Migration** | Svelte 4 to 5, stores to runes | [migration.md](references/migration.md) |
| **SvelteKit** | Load functions, form actions, SSR, page typing | [sveltekit.md](references/sveltekit.md) |
| **Performance** | Universal reactivity, avoiding over-reactivity, streaming | [performance.md](references/performance.md) |

## Essential Patterns

### Reactive State

```svelte
<script>
  let count = $state(0);           // Reactive state
  let doubled = $derived(count * 2); // Computed value
</script>
```

### Component Props

```svelte
<script>
  let { name, count = 0 } = $props();
  let { value = $bindable() } = $props(); // Two-way binding
</script>
```

### Snippets (replacing slots)

```svelte
<script>
  let { children, header } = $props();
</script>

{@render header?.()}
{@render children()}
```

### Event Handlers

```svelte
<!-- Svelte 5: use onclick, not on:click -->
<button onclick={() => count++}>Click</button>
```

### Callback Props (replacing createEventDispatcher)

```svelte
<script>
  let { onclick } = $props();
</script>

<button onclick={() => onclick?.({ data })}>Click</button>
```

## Reintersect reactive classes and context

- On a context-shared reactive `.svelte.ts` class, back every public reactive value with a private
  rune field and expose it through a getter:

```ts
class FeatureStore {
  readonly #permission = $derived(source.permission);

  get permission() {
    return this.#permission;
  }
}
```

Public rune class fields are reactive through property access; the private field plus `get`-only
accessor is this repository's encapsulation convention for a truly readonly public boundary, not a
workaround for any reactivity limitation.

- Use `$derived(expression)` directly when one expression is sufficient. Reserve `$derived.by`
  for genuinely multi-statement computation.
- Let TypeScript infer getter and function return types unless inference fails or a public boundary
  requires one.
- Context dependency injection means ownership, not a manually assembled dependency bag. A
  provider creates exactly one store and calls `setContext`; the consumer hook only calls
  `getContext` and never creates a singleton, fallback, or lifecycle.
- A store created beneath an existing provider acquires ambient context with the established hook,
  such as `useAuthContext()` or `useQueryClient()`, during initialization. Do not plumb those
  contexts through every caller.
- Place a feature provider at the narrowest lifecycle/ownership boundary that covers its consumers
  and beneath any context it depends on. Do not edit the dependency provider component merely to
  make it own unrelated children.

## TanStack Svelte Query

- Let queries and mutations own asynchronous data, pending, error, retry, cancellation, and
  identity state. Do not recreate them with Promise queues, operation IDs, stale-operation tokens,
  synchronization flags, or dependency interfaces full of browser/RPC functions.
- Return query options directly: `createQuery(() => ({ ... }))`. Compute genuinely complex
  reactive inputs outside the factory instead of turning a block-bodied options closure into a
  mini-controller that declares locals and then returns the object.
- Define owning RPC mutations inline with
  `createMutation(() => eq.mutationOptions({ ... }))`; do not hide them behind one-use wrappers.
- Acquire `useQueryClient()` inside the hook or store that owns the query workflow instead of
  requiring every component to pass it.
- Use `mutate` for UI actions whose state renders reactively. Use `mutateAsync` only when another
  operation genuinely depends on its settlement.

## Common Mistakes

1. **Using `let` without `$state`** - Variables are not reactive without `$state()`
2. **Using `$effect` for derived values** - Use `$derived` instead
3. **Using `on:click` syntax** - Use `onclick` in Svelte 5
4. **Using `createEventDispatcher`** - Use callback props instead
5. **Using `<slot>`** - Use snippets with `{@render}`
6. **Forgetting `$bindable()`** - Required for `bind:` to work
7. **Setting module-level state in SSR** - Causes cross-request leaks
8. **Sequential awaits in load functions** - Use `Promise.all` for parallel requests
9. **Hand-declaring `$env` modules** - SvelteKit generates environment-module types
10. **Showing fallback state as confirmed state** - Gate UX on a completed current-context check

## Product analytics

- Load `product-analytics` when a component introduces or materially changes a user outcome.
- Capture only browser-owned intent and outcomes that the backend cannot observe. Do not duplicate
  an authoritative server event, and never include user content, filenames, paths, URLs, or raw
  errors in properties.

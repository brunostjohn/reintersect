# Reintersect

## What is this?

This is the company monorepo. It contains _all_ of our code.

## Development flow

Before you submit a PR:

- If you changed the DB schema, make sure there are migrations and they apply correctly to your local database.
- PR against `dev`, not `main`. `main` is the production branch so if your PR breaks shit, it breaks it for everyone. Praise be to staging.

## How to get started

1. Install Corepack, Node.JS, Bun, AWS CLI, and Docker (or OrbStack, if on macOS) on your machine.
2. Run `corepack enable`.
3. In the project directory, run `pnpm infisical login` to get access to the secrets you'll _need_ to work in this repo.
4. Cd into Packages/Ui and run `pnpm build`.
5. Cd back into the root and run `pnpm install`.
6. Get yourself a Cloudflare API key and put it in a `.env` in the `apps/backend` directory. Required for SST.
7. configure the AWS cli and SSO into your reintersect account.
8. ~~Run `pnpm dev` to start _all_ the dev servers & containers (redis, postgres, etc).~~
9. Docker Compose -d up in the project directory.
10. Start the backend service (cd apps/backend && pnpm dev).
11. Start the Zero Sync Service (cd app/backend && zero:dev).
12. Start the Frontend (cd app/dashboard && pnpm dev).
13. Good luck!

## Tools you might find useful

- Stripe CLI for forwarding webhooks.

## Repo structure

The main branch is the production branch. The moment your PR is merges, that shit goes to production. Be careful with it.

```
.
└── reintersect
    ├── apps/
    │   ├── dashboard/ - main SaaS app, bulk of the code is here
    │   ├── desktop/ - basic Electron wrapper for the SaaS app
    │   ├── backend/ - self explanatory
    │   └── landing/ - same here
    ├── packages/ - this contains shared code between apps
    │   ├── ui/ - shared ui components (all the <Button />s and whatnot)
    │   ├── redis/ - package for redis. this will contain fancier stuff later
    │   ├── frecency/ - our rewrite of the frecency package from flow to ts
    │   ├── prisma-extension-redis/ - extension that caches prisma db results in redis. currently not used extensively
    │   └── database/ - shared prisma instance
    ├── config/ - all of this is self explanatory
    │   ├── eslint-config/
    │   ├── prettier-config/
    │   ├── tailwind-config/
    └── └── typescript-config/
```

## Stupid ass footguns

## How we write code

Before writing any code, take a look at the existing codebase. It's a good idea to get a sense of the codebase and how it's structured. This will also give you a vibe for what conventions we use. It's okay to ask questions if you're not sure. It's also okay if you mess up. We're all learning.

### Use Turbo

Turborepo is our monorepo management tool. It's great and will cache outputs for you. It understands the dependencies between packages and will only run the necessary tasks. Avoid using `pnpm run` directly. Use `pnpm turbo` instead.

### FOR THE LOVE OF GOD DO NOT USE CODING AGENTS

To clarify, it's okay to use them for minor refactors where you can inspect everything they're doing and double check that it's all good. But don't use them for anything else. They're not good. They're not good. They're not good. They will output horrible code. Just write the feature yourself please. If you're struggling, ask for help. With tab autocomplete AI, that's completely fine. It's a nice speed boost while coding.

### Use the pnpm catalog

Dependency management in JavaScript is hell. Especially in monorepos where you can have thousands of dependencies in a terrifying tree. Inside `pnpm-workspace.yaml`, there is a `catalog:` section. This sets the versions of packages that are shared across the monorepo. This is a good way to ensure that we're using the same version of a package across the monorepo. If it's in more than one place, it should be in the catalog. To add something to the catalog, just add it to the `catalog:` section like so:

```yaml
catalog:
  elysia: ^1.1.19
```

You can then use it in `package.json` like this:

```json
"dependencies": {
  "elysia": "catalog:"
}
```

### Write modern code

Don't `pnpm install` JQuery. Don't `pnpm install` Bootstrap. Don't use `var`. Etc, etc. We're not using any of that shit. We're using modern tools and libraries.

### Fuck object oriented programming

Please avoid writing classes. Use DTOs and arrow functions. Only use a non-arrow function if you need to use `this`. Also, unless writing Svelte 5 reactive stores (or some other good engineering reason), don't write classes. This makes it much easier to model data flow and state without dealing with hundreds of layers of abstraction.

### Use arrow functions

Already mentioned, but it's worth repeating. Use arrow functions.

### Prefer const

Mutability should be the last resort. Only use `let` if you need to mutate a value in Svelte 5 state.

### Fuck a `while` or `for` loop

Prefer to use `Array.prototype.map`, `Array.prototype.filter`, `Array.prototype.reduce`, and `Array.prototype.find` over `while` or `for` loops. This applies to most situations (like using reduce or whatever). It's easier to read a method chain than a hell nested loop. It's only worth using loops in hot regions once they come up or if you're in a weird async situation. If you're not sure, use a method chain.

### Use TypeScript

This is an industry standard. Sometimes you will be tempted to use `any` or `unknown` but don't. Use `unknown` if you're not sure what the type is, and `any` if you're sure it's safe. For the rest, use actual types. Yes, even if it means generics. If you waste a lot of time fixing some type (hello `useEdenWebSocket`), don't be afraid to just use `any`. But be aware that we'll need to fix it later.

### Don't write Svelte 4 components

These things are in the past now. Use Svelte 5. This means more work down the line refactoring old components out. Let's avoid that.

### Stick to the casing

We might change the casing of some files in the future because the web dev meta constantly changes. But for now, stick to the casing:

- `camelCase` for files, routes, variables, and basically everything else.
- `PascalCase` for types, classes, components, etc.
- `snake_case` in Terraform
- `BIG_ASS_SNAKE_CASE` for env variables, shared constants, etc.

### Avoid writing code that is not needed

I mean that. If there's a library, use the library. If there's a wrapper in the codebase, use the wrapper. Your first instinct should be to find a commonality in the codebase and use that or extend it. Only write new code when there's a reason.

## Things we know we're fucking up and are okay with doing badly until there's time to fix them

### Tests

Every good codebase has tests. We don't have them. This is mostly because we're at a super MVP stage and we're not sure what we're doing just yet. We _will_ write tests once that's over. It'll be a long few months.

### Terraform

The IaC is a mess. It needs to be cleaned up and resources need to be imported. It's because we're at that MVP stage so there's little time to do it. It's a tedious process but we'll need to fix it.

### The ESLint config

It's the "old" style eslint config. It's not the best. It's not the worst. It's just not the best. We'll fix it. The target is a flat style config.

### Tailwind

We're using Tailwind 3. Tailwind 4 is out now. It's a big change we don't have the time for. For now. It'll be a fun month fixing it.

### CI

The CI right now runs on thoughts and prayers. It's mostly because we're in a monorepo, but we don't have the time to set up a proper CI system yet. It works. Just badly.

---
name: retool-rpc
description: Retool RPC patterns for Reintersect admin tools. Use when creating, modifying, or debugging Retool RPCs for internal admin operations.
version: 1.0.0
---

# Retool RPC Skill

This skill covers the Retool RPC system in Reintersect, used for building admin tools in Retool.

## Architecture Overview

```
apps/background-jobs/src/
├── retoolRpc/                   # RPC infrastructure
│   ├── index.ts                 # Barrel export
│   ├── rpcService.ts            # RetoolRPCService (listener)
│   ├── make.ts                  # makeRpc factory
│   ├── types.ts                 # TypeScript interfaces
│   └── jsonToRpcSchema.ts       # Schema conversion
│
├── rpcs/                        # RPC implementations
│   ├── index.ts                 # Re-exports
│   ├── addToWaitlist.ts
│   ├── getWaitlist.ts
│   └── acceptFromWaitlist.ts
│
└── exports/errors/
    └── retool.ts                # Error classes
```

## Creating an RPC

RPCs are defined using the `makeRpc` factory function.

### Basic RPC

```typescript
// apps/background-jobs/src/rpcs/myRpc.ts
import { PrismaService } from "@reintersect/database";
import { Effect, Schema } from "effect";
import { makeRpc } from "@/retoolRpc/make";

export const MyRpc = makeRpc({
  name: "MyRpc",  // Unique name, PascalCase
  payload: Schema.Struct({
    // Each field MUST have title and description annotations
    userId: Schema.propertySignature(Schema.String).annotations({
      title: "userId",
      description: "The ID of the user to process",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("myRpc")(function* ({ userId }) {
    const db = yield* PrismaService;
    
    yield* Effect.annotateCurrentSpan({ userId });
    
    const user = yield* db.user.findUnique({ where: { id: userId } });
    
    return { success: true, user };
  }),
});
```

### RPC with Pagination

```typescript
export const GetWaitlist = makeRpc({
  name: "GetWaitlist",
  payload: Schema.Struct({
    limit: Schema.propertySignature(Schema.Number).annotations({
      title: "limit",
      description: "The number of items to return",
    }),
    offset: Schema.propertySignature(Schema.Number).annotations({
      title: "offset",
      description: "The number of items to skip",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("getWaitlist")(function* ({ limit, offset }) {
    const db = yield* PrismaService;
    
    const waitlist = yield* db.waitlist.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset * limit,
    });
    
    return waitlist;
  }),
});
```

### RPC with Business Logic

```typescript
export const AcceptFromWaitlist = makeRpc({
  name: "AcceptFromWaitlist",
  payload: Schema.Struct({
    email: Schema.propertySignature(Schema.String).annotations({
      title: "email",
      description: "The email of the waitlist entry to accept",
    }),
  }).pipe(Schema.asSchema),
  run: Effect.fn("acceptFromWaitlist")(function* ({ email }) {
    const db = yield* PrismaService;
    
    yield* Effect.annotateCurrentSpan({ email });

    // Validate
    const existingWaitlist = yield* db.waitlist.findFirst({
      where: { email },
    });

    if (!existingWaitlist) {
      return { success: false, message: "No waitlist entry found.", waitlist: null };
    }

    if (existingWaitlist.accepted) {
      return { success: true, message: "Already accepted.", waitlist: existingWaitlist };
    }

    // Update
    const updatedWaitlist = yield* db.waitlist.update({
      where: { id: existingWaitlist.id },
      data: { 
        accepted: true, 
        acceptedAt: new Date(), 
        updatedAt: new Date(),
      },
    });

    return { success: true, message: undefined, waitlist: updatedWaitlist };
  }),
});
```

## Payload Schema Requirements

**IMPORTANT**: Each field MUST have `title` and `description` annotations. This is required by Retool's argument format.

### Correct Pattern

```typescript
payload: Schema.Struct({
  email: Schema.propertySignature(Schema.String).annotations({
    title: "email",  // Required: shown in Retool UI
    description: "The user's email address",  // Required: tooltip in Retool
  }),
  isAdmin: Schema.propertySignature(Schema.Boolean).annotations({
    title: "isAdmin",
    description: "Whether the user should be an admin",
  }),
}).pipe(Schema.asSchema),  // Always pipe with Schema.asSchema
```

### Common Field Types

```typescript
// String
Schema.propertySignature(Schema.String).annotations({
  title: "name",
  description: "The user's name",
})

// Number
Schema.propertySignature(Schema.Number).annotations({
  title: "limit",
  description: "Maximum items to return",
})

// Boolean
Schema.propertySignature(Schema.Boolean).annotations({
  title: "isActive",
  description: "Whether the record is active",
})

// Optional string
Schema.propertySignature(Schema.optional(Schema.String)).annotations({
  title: "notes",
  description: "Optional notes",
})

// Enum/Union
Schema.propertySignature(
  Schema.Union(
    Schema.Literal("pending"),
    Schema.Literal("approved"),
    Schema.Literal("rejected"),
  )
).annotations({
  title: "status",
  description: "The approval status",
})
```

## Registering RPCs

Add RPCs to the layer composition in `apps/background-jobs/src/index.ts`:

```typescript
import { RetoolRPCService } from "@/retoolRpc";
import { 
  AcceptFromWaitlist, 
  AddToWaitlist, 
  GetWaitlist,
  MyNewRpc,  // Add import
} from "@/rpcs";

// Merge RPC layers with the RetoolRPCService
const RetoolRpcLive = Layer.mergeAll(
  RetoolRPCService.layer,
  AddToWaitlist.layer,
  GetWaitlist.layer,
  AcceptFromWaitlist.layer,
  MyNewRpc.layer,  // Add layer
);

const AllLive = Layer.mergeAll(
  // ... other layers
  RetoolRpcLive.pipe(Layer.provide(RetoolRPCService.Default)),
);
```

## Available Services

RPCs have access to all services from `MainLive`:

| Service | Import | Usage |
|---------|--------|-------|
| `PrismaService` | `@reintersect/database` | Database operations |
| `RedisClientService` | `@reintersect/effect` | Redis operations |
| `Resend` | `@reintersect/effect/services` | Email sending |
| `S3` | `@reintersect/effect/services` | File storage |
| `Stripe` | `@reintersect/effect/services` | Payment operations |

## Authentication

Retool RPC authentication is handled at the connection level via environment variables:

```typescript
// Required environment variables
RETOOL_RPC_RESOURCE_ID=your-resource-id
RETOOL_RPC_TOKEN=your-api-token  // Secret
```

There is no per-RPC authentication. Access control is managed in Retool via:
- API token permissions
- Resource-level access in Retool
- Retool user permissions

## Error Handling

### Return Structured Responses

```typescript
run: Effect.fn("myRpc")(function* ({ id }) {
  const db = yield* PrismaService;
  
  const record = yield* db.myTable.findFirst({ where: { id } });
  
  if (!record) {
    return { 
      success: false, 
      message: "Record not found.",
      data: null,
    };
  }
  
  return { 
    success: true, 
    message: undefined,
    data: record,
  };
}),
```

### Error Classes

```typescript
// apps/background-jobs/src/exports/errors/retool.ts
export class RetoolError extends Schema.TaggedError<RetoolError>()(...) {}
export class RetoolListenError extends Schema.TaggedError<RetoolListenError>()(...) {}
export class RetoolExecuteFunctionError extends Schema.TaggedError<RetoolExecuteFunctionError>()(...) {}
export class RetoolRegisterError extends Schema.TaggedError<RetoolRegisterError>()(...) {}
```

## VS Code Snippet

A snippet is available for quickly creating RPCs:

**Trigger**: `rpc`

```json
{
  "Effect Retool RPC": {
    "prefix": "rpc",
    "body": [
      "import { PrismaService } from \"@reintersect/database\";",
      "import { Effect, Schema } from \"effect\";",
      "import { makeRpc } from \"@/retoolRpc/make\";",
      "",
      "export const $1 = makeRpc({",
      "  name: \"$1\",",
      "  payload: Schema.Struct({",
      "    $2: Schema.propertySignature(Schema.String).annotations({",
      "      title: \"$2\",",
      "      description: \"$3\",",
      "    }),",
      "  }).pipe(Schema.asSchema),",
      "  run: Effect.fn(\"$4\")(function* ({ $2 }) {",
      "    const db = yield* PrismaService;",
      "    yield* Effect.annotateCurrentSpan({ $2 });",
      "    $0",
      "  }),",
      "});"
    ]
  }
}
```

## Naming Conventions

| Entity | Convention | Example |
|--------|------------|---------|
| RPC name (export) | `PascalCase` | `AddToWaitlist` |
| RPC name property | `PascalCase` | `name: "AddToWaitlist"` |
| Effect.fn span | `camelCase` | `Effect.fn("addToWaitlist")` |
| File name | `camelCase.ts` | `addToWaitlist.ts` |
| Field titles | `camelCase` | `title: "userId"` |

## File Locations

| Purpose | Path |
|---------|------|
| RPC definitions | `apps/background-jobs/src/rpcs/*.ts` |
| RPC factory | `apps/background-jobs/src/retoolRpc/make.ts` |
| RPC service | `apps/background-jobs/src/retoolRpc/rpcService.ts` |
| Error classes | `apps/background-jobs/src/exports/errors/retool.ts` |
| VS Code snippet | `.vscode/snips.code-snippets` |

## Testing RPCs

RPCs can be tested by mocking the Effect services:

```typescript
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { AddToWaitlist } from "@/rpcs/addToWaitlist";
import { PrismaTestLayer } from "@reintersect/database/test";

describe("AddToWaitlist", () => {
  it.effect("adds email to waitlist", Effect.fn(function* () {
    const result = yield* AddToWaitlist.run({ email: "test@example.com" });
    
    expect(result.success).toBe(true);
    expect(result.waitlist?.email).toBe("test@example.com");
  }, Effect.provide(PrismaTestLayer)));
});
```

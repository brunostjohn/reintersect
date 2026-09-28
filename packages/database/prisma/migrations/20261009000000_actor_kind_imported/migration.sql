-- Imported Slack people get their own actor kind; Postgres needs the new value committed before the shape check can use it.
ALTER TYPE "ActorKind" ADD VALUE 'imported';

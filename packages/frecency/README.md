# @reintersect/frecency

A TypeScript implementation of the frecency algorithm for sorting search results based on frequency and recency.

## Installation

```bash
pnpm add @reintersect/frecency
```

## Usage

```typescript
import Frecency from "@reintersect/frecency";

const frecency = new Frecency({
  key: "my-search-results",
  timestampsLimit: 10,
  recentSelectionsLimit: 100,
  idAttribute: "_id",
});

// Save a selection
frecency.save({
  searchQuery: "john",
  selectedId: "john-doe-123",
});

// Sort results
const sortedResults = frecency.sort({
  searchQuery: "john",
  results: [
    { _id: "john-doe-123", name: "John Doe" },
    { _id: "jane-smith-456", name: "Jane Smith" },
  ],
});
```

## API

### Constructor Options

- `key` (required): Unique identifier for this frecency instance
- `timestampsLimit` (optional): Max number of timestamps to save (default: 10)
- `recentSelectionsLimit` (optional): Max number of IDs to store (default: 100)
- `idAttribute` (optional): Attribute or function to get result ID (default: '\_id')

### Methods

- `save(params)`: Save a selection
- `sort(params)`: Sort results by frecency score

## License

MIT

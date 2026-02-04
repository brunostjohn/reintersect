import type { FrecencyData, FrecencyOptions, SaveParams, SortParams } from "./types";
import { isSubQuery, localStorageEnabled } from "./utils";

class Frecency {
  // Used to create key that will be used to save frecency data in localStorage.
  private _key: string;
  // Max number of timestamps to save for recent selections of a result.
  private _timestampsLimit: number;
  // Max number of IDs that should be stored in frecency to limit the object size.
  private _recentSelectionsLimit: number;
  // Attribute to use as the search result's id.
  private _idAttribute: string | ((result: any) => string);

  private _localStorageEnabled: boolean;
  private _frecency: FrecencyData;

  constructor({ key, timestampsLimit, recentSelectionsLimit, idAttribute }: FrecencyOptions) {
    if (!key) throw new Error("key is required.");

    this._key = key;
    this._timestampsLimit = timestampsLimit || 10;
    this._recentSelectionsLimit = recentSelectionsLimit || 100;
    this._idAttribute = idAttribute || "_id";

    // If localStorage is disabled, the methods in this class will be no-ops.
    this._localStorageEnabled = localStorageEnabled();
    this._frecency = this._getFrecencyData();
  }

  /**
   * Updates frecency data after user selects a result.
   * @param params
   *   @prop searchQuery - The search query the user entered.
   *   @prop selectedId - String representing the ID of the search result selected.
   */
  save({ searchQuery, selectedId }: SaveParams): void {
    if (!selectedId || !this._localStorageEnabled) return;

    const now = Date.now();

    // Reload frecency here to pick up frecency updates from other tabs.
    const frecency = this._getFrecencyData();

    // Associate the selection with the search query used. This lets us sort this
    // selection higher when the user enters the search query again. See:
    // https://slack.engineering/a-faster-smarter-quick-switcher-77cbc193cb60#80de
    this._updateFrecencyByQuery(frecency, searchQuery, selectedId, now);

    // Associate the selection with its ID. If the user doesn't enter the same search
    // query as before, but this selection shows up in the list of results, we still
    // want this selection to show up higher because it was recently selected. See:
    // https://slack.engineering/a-faster-smarter-quick-switcher-77cbc193cb60#700c
    this._updateFrecencyById(frecency, searchQuery, selectedId, now);

    this._cleanUpOldIds(frecency, selectedId);
    this._saveFrecencyData(frecency);

    this._frecency = frecency;
  }

  // Returns the key that will be used to save frecency data in storage.
  private _getFrecencyKey(): string {
    return `frecency_${this._key}`;
  }

  // Reads frecency data from storage and returns the frecency object if
  // the stored frecency data is valid.
  private _getFrecencyData(): FrecencyData {
    const defaultFrecency: FrecencyData = {
      queries: {},
      selections: {},
      recentSelections: [],
    };

    if (!this._localStorageEnabled) return defaultFrecency;

    const savedData = localStorage.getItem(this._getFrecencyKey());
    if (!savedData) return defaultFrecency;

    try {
      return JSON.parse(savedData);
    } catch (e) {
      return defaultFrecency;
    }
  }

  /**
   * Save frecency data back to storage.
   * @param frecency
   */
  private _saveFrecencyData(frecency: FrecencyData): void {
    if (!this._localStorageEnabled) return;
    localStorage.setItem(this._getFrecencyKey(), JSON.stringify(frecency));
  }

  /**
   * Updates frecency by the search query the user entered when selecting a result.
   * @param frecency - Frecency object to be modified in place.
   * @param searchQuery - Search query the user entered.
   * @param selectedId - ID of search result the user selected.
   * @param now - Current time in milliseconds.
   */
  private _updateFrecencyByQuery(
    frecency: FrecencyData,
    searchQuery: string | undefined,
    selectedId: string,
    now: number,
  ): void {
    if (!searchQuery) return;

    const queries = frecency.queries;
    if (!queries[searchQuery]) queries[searchQuery] = [];

    const previousSelection = queries[searchQuery].find((selection) => {
      return selection.id === selectedId;
    });

    // If this ID was not selected previously for this search query, we'll
    // create a new entry.
    if (!previousSelection) {
      queries[searchQuery].push({
        id: selectedId,
        timesSelected: 1,
        selectedAt: [now],
      });
      return;
    }

    // Otherwise, increment the previous entry.
    previousSelection.timesSelected += 1;
    previousSelection.selectedAt.push(now);

    // Limit the selections timestamps.
    if (previousSelection.selectedAt.length > this._timestampsLimit) {
      previousSelection.selectedAt.shift();
    }
  }

  /**
   * Updates frecency by the ID of the result selected.
   * @param frecency - Frecency object to be modified in place.
   * @param searchQuery - Search query the user entered.
   * @param selectedId - ID of search result the user selected.
   * @param now - Current time in milliseconds.
   */
  private _updateFrecencyById(
    frecency: FrecencyData,
    searchQuery: string | undefined,
    selectedId: string,
    now: number,
  ): void {
    const selections = frecency.selections;
    const previousSelection = selections[selectedId];

    // If this ID was not selected previously, we'll create a new entry.
    if (!previousSelection) {
      selections[selectedId] = {
        timesSelected: 1,
        selectedAt: [now],
        queries: {},
      };

      if (searchQuery) selections[selectedId].queries[searchQuery] = true;
      return;
    }

    // Otherwise, update the previous entry.
    previousSelection.timesSelected += 1;
    previousSelection.selectedAt.push(now);

    // Limit the selections timestamps.
    if (previousSelection.selectedAt.length > this._timestampsLimit) {
      previousSelection.selectedAt.shift();
    }

    // Remember which search queries this result was selected for so we can
    // remove this result from frecency later when cleaning up.
    if (searchQuery) previousSelection.queries[searchQuery] = true;
  }

  /**
   * Remove the oldest IDs in the frecency data once the number of IDs
   * saved in frecency has exceeded the limit.
   * @param frecency - Frecency object to be modified in place.
   * @param selectedId - ID of search result the user selected.
   */
  private _cleanUpOldIds(frecency: FrecencyData, selectedId: string): void {
    const recentSelections = frecency.recentSelections;

    // If frecency already contains the selected ID, shift it to the front.
    if (recentSelections.includes(selectedId)) {
      frecency.recentSelections = [
        selectedId,
        ...recentSelections.filter((id) => id !== selectedId),
      ];
      return;
    }

    // Otherwise add the selected ID to the front of the list.
    if (recentSelections.length < this._recentSelectionsLimit) {
      frecency.recentSelections = [selectedId, ...recentSelections];
      return;
    }

    // If the number of recent selections has gone over the limit, we'll remove
    // the least recently used ID from the frecency data.
    const idToRemove = recentSelections.pop();

    frecency.recentSelections = [selectedId, ...recentSelections];

    if (idToRemove) {
      const selectionById = frecency.selections[idToRemove];
      if (!selectionById) return;
      delete frecency.selections[idToRemove];

      Object.keys(selectionById.queries).forEach((query) => {
        frecency.queries[query] = frecency.queries[query].filter((selection) => {
          return selection.id !== idToRemove;
        });

        if (frecency.queries[query].length === 0) {
          delete frecency.queries[query];
        }
      });
    }
  }

  /**
   * Sorts a list of search results based on the saved frecency data.
   * @param params
   *   @prop searchQuery - The search query the user entered.
   *   @prop results - The list of search results to sort.
   * @return Search results sorted by frecency.
   */
  sort({ searchQuery, results }: SortParams): any[] {
    if (!this._localStorageEnabled) return results;
    this._calculateFrecencyScores(results, searchQuery);

    // For recent selections, sort by frecency. Otherwise, fall back to
    // server-side sorting.
    const recentSelections = results.filter((result) => (result as any)._frecencyScore > 0);
    const otherSelections = results.filter((result) => (result as any)._frecencyScore === 0);

    const sortedResults = [
      ...recentSelections.sort((a, b) => (b as any)._frecencyScore - (a as any)._frecencyScore),
      ...otherSelections,
    ];

    return sortedResults.map((result) => {
      delete (result as any)._frecencyScore;
      return result;
    });
  }

  /**
   * Returns the ID of a search result that will be used for sorting.
   * @param result - Search result to retrieve the ID from.
   * @return The ID of the search result.
   */
  private _getId(result: any): string {
    if (typeof this._idAttribute === "function") {
      return this._idAttribute(result);
    } else {
      return result[this._idAttribute];
    }
  }

  /**
   * Calculates frecency scores for each search results and saves the score
   * on the result object.
   * @param results - List of search results to calculate scores for.
   * @param searchQuery - Search query the user entered.
   */
  private _calculateFrecencyScores(results: any[], searchQuery?: string): void {
    const now = Date.now();

    results.forEach((result) => {
      const resultId = this._getId(result);

      // Try calculating frecency score by exact query match.
      const frecencyForQuery = searchQuery && this._frecency.queries[searchQuery];

      if (frecencyForQuery) {
        const selection = frecencyForQuery.find((selection) => {
          return selection.id === resultId;
        });

        if (selection) {
          (result as any)._frecencyScore = this._calculateScore(
            selection.selectedAt,
            selection.timesSelected,
            now,
          );
          return;
        }
      }

      // Try calculating frecency score by sub-query match.
      const subQueries = Object.keys(this._frecency.queries).filter((query) => {
        return isSubQuery(searchQuery, query);
      });

      // Use for-loop to allow early-return.
      for (const subQuery of subQueries) {
        const selection = this._frecency.queries[subQuery].find((selection) => {
          return selection.id === resultId;
        });

        if (selection) {
          // Reduce the score because this is not an exact query match.
          (result as any)._frecencyScore =
            0.7 * this._calculateScore(selection.selectedAt, selection.timesSelected, now);
          return;
        }
      }

      // Try calculating frecency score by ID.
      const selection = this._frecency.selections[resultId];
      if (selection) {
        // Reduce the score because this is not an exact query match.
        (result as any)._frecencyScore =
          0.5 * this._calculateScore(selection.selectedAt, selection.timesSelected, now);
        return;
      }

      (result as any)._frecencyScore = 0;
    });
  }

  /**
   * Calculates a frecency score based on the timestamps a resources was selected,
   * the total number of times selected, and the current time.
   * @param timestamps - Timestamps of recent selections.
   * @param timesSelected - Total number of times selected.
   * @param now - Current time in milliseconds.
   * @return The calculated frecency score.
   */
  private _calculateScore(timestamps: number[], timesSelected: number, now: number): number {
    if (timestamps.length === 0) return 0;

    const hour = 1000 * 60 * 60;
    const day = 24 * hour;

    const totalScore = timestamps.reduce((score, timestamp) => {
      if (timestamp >= now - 3 * hour) return score + 100;
      if (timestamp >= now - day) return score + 80;
      if (timestamp >= now - 3 * day) return score + 60;
      if (timestamp >= now - 7 * day) return score + 30;
      if (timestamp >= now - 14 * day) return score + 10;
      return score;
    }, 0);

    return timesSelected * (totalScore / timestamps.length);
  }
}

export default Frecency;
export * from "./types";
export * from "./utils";

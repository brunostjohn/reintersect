import type { RelaxationState } from "./types";
import { Array, Number, Option, Order, pipe } from "effect";
import {
  PASSPORT_RELAXATION_ANGLE_MARGIN,
  PASSPORT_RELAXATION_PASSES,
  PASSPORT_RELAXATION_RADIUS_MARGIN,
  PASSPORT_RELAXATION_STALL_PASSES,
} from "./constants";

interface GroupView {
  readonly order: Uint32Array;
  readonly angles: Float64Array;
  readonly widest: number;
}

interface Contact {
  readonly first: number;
  readonly second: number;
}

interface RadialInterval {
  readonly low: number;
  readonly high: number;
}

const angularReach = (state: RelaxationState, { first, second }: Contact) =>
  (state.span[first] + state.span[second]) / 2 + PASSPORT_RELAXATION_ANGLE_MARGIN;

const overlapsAngularly = (state: RelaxationState, contact: Contact) =>
  Math.abs(state.angle[contact.second] - state.angle[contact.first]) < angularReach(state, contact);

const collides = (state: RelaxationState, contact: Contact) =>
  overlapsAngularly(state, contact) &&
  Math.abs(state.radius[contact.second] - state.radius[contact.first]) <
    (state.thickness[contact.first] + state.thickness[contact.second]) / 2;

const outranks = (state: RelaxationState, winner: number, loser: number) =>
  state.salience[winner] > state.salience[loser] ||
  (state.salience[winner] === state.salience[loser] && state.ids[winner] < state.ids[loser]);

interface LowerBoundOptions {
  readonly values: Float64Array;
  readonly target: number;
  readonly low: number;
  readonly high: number;
}

const lowerBound = ({ values, target, low, high }: LowerBoundOptions): number => {
  if (low >= high) return low;

  const middle = Math.floor((low + high) / 2);

  return values[middle] < target
    ? lowerBound({ values, target, low: middle + 1, high })
    : lowerBound({ values, target, low, high: middle });
};

interface RivalsOptions {
  readonly view: GroupView;
  readonly winner: number;
  readonly loser: number;
}

const rivalsOf = (state: RelaxationState, { view, winner, loser }: RivalsOptions) => {
  const reach = (state.span[loser] + view.widest) / 2 + PASSPORT_RELAXATION_ANGLE_MARGIN;
  const bound = (target: number) =>
    lowerBound({ values: view.angles, target, low: 0, high: view.angles.length });
  const nearby = view.order.subarray(
    bound(state.angle[loser] - reach),
    bound(state.angle[loser] + reach),
  );

  return Array.prepend(
    Array.filter(
      Array.fromIterable(nearby),
      (other) =>
        other !== loser &&
        other !== winner &&
        outranks(state, other, loser) &&
        overlapsAngularly(state, { first: other, second: loser }),
    ),
    winner,
  );
};

interface FreeRadiusOptions {
  readonly loser: number;
  readonly rivals: ReadonlyArray<number>;
  readonly away: number;
}

const freeRadius = (state: RelaxationState, { loser, rivals, away }: FreeRadiusOptions) => {
  const { radiusMin, radiusMax } = state.limits[loser];
  const current = state.radius[loser];
  const blocked = pipe(
    rivals,
    Array.map((other) => {
      const half =
        (state.thickness[other] + state.thickness[loser]) / 2 + PASSPORT_RELAXATION_RADIUS_MARGIN;

      return { low: state.radius[other] - half, high: state.radius[other] + half };
    }),
    Array.sort(Order.mapInput(Order.number, (interval: RadialInterval) => interval.low)),
  );
  const reaches = Array.scan(blocked, radiusMin, (reach, interval) =>
    Math.max(reach, interval.high),
  );
  const gaps = Array.append(
    Array.zipWith(reaches, blocked, (low, interval) => ({
      low,
      high: Math.min(interval.low, radiusMax),
    })),
    { low: Array.lastNonEmpty(reaches), high: radiusMax },
  );

  return pipe(
    Array.filter(gaps, (gap) => gap.low <= gap.high),
    Array.map((gap) => Number.clamp(current, { minimum: gap.low, maximum: gap.high })),
    Array.match({
      onEmpty: () => Option.none(),
      onNonEmpty: (candidates) =>
        Option.some(
          Array.min(
            candidates,
            Order.combine(
              Order.mapInput(Order.number, (radius: number) => Math.abs(radius - current)),
              Order.mapInput(Order.number, (radius: number) =>
                Math.sign(radius - current) === away ? 0 : 1,
              ),
            ),
          ),
        ),
    }),
  );
};

const coinSign = (random: () => number) => (random() < 0.5 ? 1 : -1);

const separate = (state: RelaxationState, view: GroupView, contact: Contact) => {
  const loserIsSecond = outranks(state, contact.first, contact.second);
  const winner = loserIsSecond ? contact.first : contact.second;
  const loser = loserIsSecond ? contact.second : contact.first;
  const offset = state.radius[loser] - state.radius[winner];
  const away = offset === 0 ? coinSign(state.random[loser]) : Math.sign(offset);

  const radial = freeRadius(state, {
    loser,
    rivals: rivalsOf(state, { view, winner, loser }),
    away,
  });

  if (Option.isSome(radial)) {
    state.radius[loser] = radial.value;
    return true;
  }

  const reach = angularReach(state, contact);
  const shifted = Number.clamp(state.angle[winner] + (loserIsSecond ? -reach : reach), {
    minimum: state.limits[loser].angleMin,
    maximum: state.limits[loser].angleMax,
  });

  if (shifted === state.angle[loser]) return false;

  state.angle[loser] = shifted;
  return true;
};

const sweepGroup = (state: RelaxationState, members: ReadonlyArray<number>) => {
  const order = Uint32Array.from(
    Array.sort(
      members,
      Order.combine(
        Order.mapInput(Order.number, (index: number) => state.angle[index]),
        Order.mapInput(Order.string, (index: number) => state.ids[index]),
      ),
    ),
  );
  const view = {
    order,
    angles: Float64Array.from(order, (index) => state.angle[index]),
    widest: Array.reduce(members, 0, (most, index) => Math.max(most, state.span[index])),
  };
  const moves = new Uint32Array(1);

  for (const [position, first] of order.entries()) {
    const reach = (state.span[first] + view.widest) / 2 + PASSPORT_RELAXATION_ANGLE_MARGIN;

    for (const second of order.subarray(position + 1)) {
      if (state.angle[second] - state.angle[first] >= reach) break;
      if (collides(state, { first, second }) && separate(state, view, { first, second })) {
        moves[0] += 1;
      }
    }
  }

  return moves[0];
};

interface GroupPassOptions {
  readonly members: ReadonlyArray<number>;
  readonly pass: number;
  readonly fewest: number;
  readonly stalled: number;
}

const relaxGroup = (state: RelaxationState, options: GroupPassOptions) => {
  if (options.pass > PASSPORT_RELAXATION_PASSES) return;
  if (options.stalled >= PASSPORT_RELAXATION_STALL_PASSES) return;

  const moves = sweepGroup(state, options.members);

  if (moves === 0) return;

  relaxGroup(state, {
    members: options.members,
    pass: options.pass + 1,
    fewest: Math.min(options.fewest, moves),
    stalled: moves < options.fewest ? 0 : options.stalled + 1,
  });
};

export const relax = (state: RelaxationState) => {
  for (const members of state.groups) {
    relaxGroup(state, { members, pass: 1, fewest: Infinity, stalled: 0 });
  }
};

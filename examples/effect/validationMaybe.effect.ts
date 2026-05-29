/**
 * Effect's native `Either` and `Option` modules as replacements for this repo's
 * hand-rolled `Validation<E, T>` and `Maybe<T>` monad wrappers.
 *
 * Custom wrappers live in:
 *   - src/shared/esh.lib.fphelpers/fptswrappers/validation.ts  (Validation<E, T>)
 *   - src/shared/esh.lib.fphelpers/fptswrappers/maybe.ts        (Maybe<T>)
 *
 * Both are class-based adapters over fp-ts. Effect ships the same algebras as
 * plain, data-last modules (`Either`, `Option`) that are designed for `pipe`,
 * so no custom wrapper class is needed.
 *
 * Run with:  npx tsx examples/effect/validationMaybe.effect.ts
 */
import { Either, Option, pipe } from 'effect';

// ---------------------------------------------------------------------------
// VALIDATION  ->  Effect `Either`
//
// Custom wrapper method            ->  Effect function
//   Success(x) / Fail(e)           ->  Either.right(x) / Either.left(e)
//   map                            ->  Either.map
//   failMap                        ->  Either.mapLeft
//   flatMap                        ->  Either.flatMap
//   bimap                          ->  Either.mapBoth
//   cata(fFail, fSuccess)          ->  Either.match({ onLeft, onRight })
//   isSuccess / isFail             ->  Either.isRight / Either.isLeft
//   ap                             ->  Either.zipWith / Either.all
//   apAccStrings (error accumul.)  ->  manual accumulation helper (see below)
// ---------------------------------------------------------------------------

function validationDemos(): void {
  console.log('=== VALIDATION -> Either ===');

  // Success(x) -> Either.right(x) ; Fail(e) -> Either.left(e)
  const ok: Either.Either<number, string> = Either.right(42);
  const err: Either.Either<number, string> = Either.left('boom');
  console.log('Success/Fail ->', JSON.stringify(ok), JSON.stringify(err));

  // map -> Either.map (only touches the Right/Success channel)
  const mapped = pipe(
    ok,
    Either.map(n => n + 1)
  );
  console.log('map ->', JSON.stringify(mapped));

  // failMap -> Either.mapLeft (only touches the Left/Fail channel)
  const failMapped = pipe(
    err,
    Either.mapLeft(e => `error: ${e}`)
  );
  console.log('failMap ->', JSON.stringify(failMapped));

  // flatMap -> Either.flatMap (chain a validation that may itself fail)
  const parseEven = (n: number): Either.Either<number, string> =>
    n % 2 === 0 ? Either.right(n) : Either.left(`${n} is odd`);
  const flatMapped = pipe(ok, Either.flatMap(parseEven));
  const flatMappedFail = pipe(Either.right(43), Either.flatMap(parseEven));
  console.log('flatMap ->', JSON.stringify(flatMapped), JSON.stringify(flatMappedFail));

  // bimap -> Either.mapBoth (transform both channels at once)
  const biOk = pipe(
    ok,
    Either.mapBoth({ onLeft: (e: string) => `E:${e}`, onRight: n => n * 10 })
  );
  const biErr = pipe(
    err,
    Either.mapBoth({ onLeft: (e: string) => `E:${e}`, onRight: (n: number) => n * 10 })
  );
  console.log('bimap ->', JSON.stringify(biOk), JSON.stringify(biErr));

  // cata(fFail, fSuccess) -> Either.match({ onLeft, onRight })
  const cataOk = pipe(
    ok,
    Either.match({
      onLeft: e => `failed: ${e}`,
      onRight: n => `succeeded: ${n}`,
    })
  );
  const cataErr = pipe(
    err,
    Either.match({
      onLeft: e => `failed: ${e}`,
      onRight: (n: number) => `succeeded: ${n}`,
    })
  );
  console.log('cata ->', cataOk, '|', cataErr);

  // isSuccess / isFail -> Either.isRight / Either.isLeft
  console.log('isSuccess/isFail ->', Either.isRight(ok), Either.isLeft(err));

  // -------------------------------------------------------------------------
  // ERROR ACCUMULATION  (custom `apAccStrings`)
  //
  // The custom wrapper used an fp-ts `Validation` applicative built from a
  // string Semigroup so that `ap` would CONCATENATE all the left/error
  // messages (joined by ', ') instead of short-circuiting on the first one.
  //
  // Effect's `Either.flatMap` short-circuits, so here we replicate the
  // accumulating semantics with a small helper that collects every `Left`
  // message and, only if there are none, returns the tuple of `Right` values.
  // (In real code you'd reach for `Schema` or `Effect.validateAll`, but this
  // mirrors `apAccStrings` faithfully and stays self-contained.)
  // -------------------------------------------------------------------------
  const accumulate = <T extends ReadonlyArray<Either.Either<unknown, string>>>(
    eithers: T,
    separator = ', '
  ): Either.Either<{ [K in keyof T]: Either.Either.Right<T[K]> }, string> => {
    const errors: string[] = [];
    const values: unknown[] = [];
    for (const e of eithers) {
      if (Either.isLeft(e)) {
        errors.push(e.left);
      } else {
        values.push(e.right);
      }
    }
    return errors.length > 0
      ? Either.left(errors.join(separator))
      : (Either.right(values) as Either.Either<
          { [K in keyof T]: Either.Either.Right<T[K]> },
          string
        >);
  };

  const validateName = (name: string): Either.Either<string, string> =>
    name.length > 0 ? Either.right(name) : Either.left('name is required');
  const validateAge = (age: number): Either.Either<number, string> =>
    age >= 0 ? Either.right(age) : Either.left('age must be >= 0');

  // All fields valid -> single Right with the tuple of values.
  const accOk = accumulate([validateName('Ada'), validateAge(36)] as const);
  console.log('apAccStrings (all valid) ->', JSON.stringify(accOk));

  // Two failing fields -> ONE Left with both messages joined by ', '.
  const accErr = accumulate([validateName(''), validateAge(-1)] as const);
  console.log('apAccStrings (two errors accumulated) ->', JSON.stringify(accErr));

  // successOrThrow -> Either.getOrThrowWith (throw on Left, unwrap on Right)
  const unwrapped = Either.getOrThrowWith(ok, e => new Error(String(e)));
  console.log('successOrThrow ->', unwrapped);
}

// ---------------------------------------------------------------------------
// MAYBE  ->  Effect `Option`
//
// Custom wrapper method            ->  Effect function
//   Some(x) / None()               ->  Option.some(x) / Option.none()
//   fromNull / fromUndefined       ->  Option.fromNullable
//   fromFalsy                      ->  small wrapper (see fromFalsy below)
//   map                            ->  Option.map
//   flatMap                        ->  Option.flatMap
//   filter                         ->  Option.filter
//   cata(fNone, fSome)             ->  Option.match({ onNone, onSome })
//   orJust(default)                ->  Option.getOrElse(() => default)
//   orNull                         ->  Option.getOrNull
//   orUndefined                    ->  Option.getOrUndefined
//   isSome / isNone                ->  Option.isSome / Option.isNone
//   orElseThrow                    ->  Option.getOrThrowWith
// ---------------------------------------------------------------------------

// fromFalsy -> Effect has no direct equivalent, so wrap fromNullable + a guard.
const fromFalsy = <T>(arg: T | null | undefined): Option.Option<T> =>
  arg ? Option.some(arg) : Option.none();

function maybeDemos(): void {
  console.log('\n=== MAYBE -> Option ===');

  // Some(x) -> Option.some(x) ; None() -> Option.none()
  const some: Option.Option<number> = Option.some(10);
  const none: Option.Option<number> = Option.none();
  console.log('Some/None ->', JSON.stringify(some), JSON.stringify(none));

  // fromNull / fromUndefined -> Option.fromNullable (null AND undefined -> none)
  console.log(
    'fromNullable ->',
    JSON.stringify(Option.fromNullable<number | null>(null)),
    JSON.stringify(Option.fromNullable(5))
  );

  // fromFalsy -> custom wrapper (0, '', false, null, undefined -> none)
  console.log(
    'fromFalsy ->',
    JSON.stringify(fromFalsy(0)),
    JSON.stringify(fromFalsy('hi'))
  );

  // map -> Option.map (Some maps, None stays None)
  const mappedSome = pipe(
    some,
    Option.map(n => n * 2)
  );
  const mappedNone = pipe(
    none,
    Option.map(n => n * 2)
  );
  console.log('map ->', JSON.stringify(mappedSome), JSON.stringify(mappedNone));

  // flatMap -> Option.flatMap (chain to a Some or a None)
  const half = (n: number): Option.Option<number> =>
    n % 2 === 0 ? Option.some(n / 2) : Option.none();
  const flatToSome = pipe(some, Option.flatMap(half)); // 10 -> Some(5)
  const flatToNone = pipe(Option.some(7), Option.flatMap(half)); // 7 -> None
  console.log('flatMap ->', JSON.stringify(flatToSome), JSON.stringify(flatToNone));

  // filter -> Option.filter (predicate fail turns Some into None)
  const filterKeep = pipe(
    some,
    Option.filter(n => n > 5)
  );
  const filterDrop = pipe(
    some,
    Option.filter(n => n > 50)
  );
  console.log('filter ->', JSON.stringify(filterKeep), JSON.stringify(filterDrop));

  // cata(fNone, fSome) -> Option.match({ onNone, onSome })
  const matchSome = pipe(
    some,
    Option.match({ onNone: () => 'nothing', onSome: n => `got ${n}` })
  );
  const matchNone = pipe(
    none,
    Option.match({ onNone: () => 'nothing', onSome: (n: number) => `got ${n}` })
  );
  console.log('cata ->', matchSome, '|', matchNone);

  // orJust(default) -> Option.getOrElse(() => default)
  console.log(
    'orJust ->',
    pipe(
      some,
      Option.getOrElse(() => -1)
    ),
    pipe(
      none,
      Option.getOrElse(() => -1)
    )
  );

  // orNull / orUndefined -> Option.getOrNull / Option.getOrUndefined
  console.log('orNull ->', Option.getOrNull(some), Option.getOrNull(none));
  console.log('orUndefined ->', Option.getOrUndefined(some), Option.getOrUndefined(none));

  // isSome / isNone -> Option.isSome / Option.isNone
  console.log('isSome/isNone ->', Option.isSome(some), Option.isNone(none));

  // orElseThrow -> Option.getOrThrowWith
  console.log('orElseThrow (Some) ->', Option.getOrThrowWith(some, () => new Error('empty')));
  try {
    Option.getOrThrowWith(none, () => new Error('value was None'));
  } catch (e) {
    console.log('orElseThrow (None) -> threw:', (e as Error).message);
  }
}

export async function main(): Promise<void> {
  validationDemos();
  maybeDemos();
}

if (require.main === module) {
  void main();
}

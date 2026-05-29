# fp-ts / io-ts → Effect-TS: side-by-side

A practical comparison of this repo's current functional stack (`fp-ts` + `io-ts` +
hand-rolled monad wrappers) against the equivalent code written with
[**Effect**](https://effect.website) 3.x.

Effect is the de-facto successor to fp-ts — the fp-ts maintainers have folded their
work into Effect, which unifies `Either` / `Option` / `Task` / `Reader` into a single
`Effect<A, E, R>` type plus a batteries-included standard library (`Schema`, fibers,
layers, etc.).

The runnable translations live in [`examples/effect/`](examples/effect/) — each file
is executable and mirrors a real file in `src/`:

| Demo file | Translates | Topic |
|---|---|---|
| [`asyncTasks.effect.ts`](examples/effect/asyncTasks.effect.ts) | `src/asyncTasks.ts` | async pipeline (`TaskEither` → `Effect`) |
| [`codecs.effect.ts`](examples/effect/codecs.effect.ts) | `src/shared/io-ts-utils/*` | validation (`io-ts` → `Schema`) |
| [`validationMaybe.effect.ts`](examples/effect/validationMaybe.effect.ts) | `src/shared/esh.lib.fphelpers/fptswrappers/*` | custom `Validation`/`Maybe` → `Either`/`Option` |

```bash
npm run example:effect        # run all three demos
npm run example:async          # just the async pipeline
npm run example:codecs         # just the Schema codecs
npm run example:validation     # just Either/Option
```

> **TypeScript-version note.** This repo pins `typescript@^4.x`, but Effect 3.x's
> *type definitions* want TS ≥ 5.4. The examples run via [`tsx`](https://tsx.is)
> (esbuild transpile-only — it strips types, so runtime is unaffected). They execute
> correctly today; full editor/`tsc` type-checking of the Effect files would need a
> TS 5.4+ upgrade, which is intentionally out of scope here. Nothing in `examples/`
> is part of the main `tsc` build (`tsconfig.json` only includes `src/**`), so the
> existing build and 100%-coverage gate are untouched.

---

## 1. Async pipeline — `TaskEither` → `Effect`

The original (`src/asyncTasks.ts`) wires a fake HTTP call through validation and a
follow-up step, mapping the error channel to a string.

**Conceptual mapping**

| fp-ts | Effect |
|---|---|
| `TaskEither<E, A>` | `Effect<A, E>` *(note: type-params reversed)* |
| `tryCatch(thunk, onReject)` | `Effect.tryPromise({ try, catch })` |
| `chainEitherK(f)` / `chain(f)` | `Effect.flatMap(f)` |
| `mapLeft(f)` | `Effect.mapError(f)` |
| `await te()` → `Either<E, A>` | `Effect.runPromiseExit(eff)` → `Exit<A, E>` |

**Before — fp-ts**

```ts
const test = pipe(
  tryCatch(
    () => fakeAxiosGet(),
    reason => (reason instanceof Error ? reason : new Error(JSON.stringify(reason)))
  ),
  chainEitherK(validate),   // Either<Error, string>
  chain(followUp),          // TaskEither<Error, string>
  mapLeft(err => err.message)
);
const output: Either<string, string> = await test();
```

**After — Effect** (generator idiom; a point-free `pipe` variant is also in the file)

```ts
const pipeline = (get: () => Promise<unknown>) =>
  pipe(
    Effect.gen(function* () {
      const raw    = yield* Effect.tryPromise({
        try: () => get(),
        catch: reason =>
          reason instanceof Error ? reason : new Error(JSON.stringify(reason)),
      });
      const valid  = yield* validate(raw);    // Effect.succeed | Effect.fail
      return         yield* followUp(valid);   // Effect.succeed | Effect.fail
    }),
    Effect.mapError(err => err.message)
  );

const exit = await Effect.runPromiseExit(pipeline(fakeAxiosGet)); // Exit<string, string>
```

- The generator form reads top-to-bottom like `async/await`, but stays a pure,
  lazily-evaluated value until `runPromiseExit` — no `.pipe(chain(...))` nesting.
- Errors accumulate into the `E` type-parameter automatically; `mapError` is the
  direct analogue of `mapLeft`.
- fp-ts's `Either<E, A>` result becomes Effect's richer `Exit<A, E>` (a `Cause` that
  also models defects/interruption, rendered here with `Cause.pretty`).

---

## 2. Validation codecs — `io-ts` → `Schema`

The repo has a folder of custom `io-ts` codecs (`src/shared/io-ts-utils/`). Each is a
`new t.Type(...)` with a hand-written `validate` built from `pipe` + `chain`. Effect's
`Schema` expresses the same refinements declaratively.

**Conceptual mapping**

| io-ts | Effect `Schema` |
|---|---|
| `codec.decode(u): Either<Errors, A>` | `Schema.decodeUnknownEither(schema)(u)` |
| `t.string` refined by `regExp.test` | `Schema.String.pipe(Schema.pattern(re))` |
| `t.brand(t.number, x => x >= 0, 'Positive')` | `Schema.Number.pipe(Schema.greaterThanOrEqualTo(0), Schema.brand('Positive'))` |
| `t.intersection([PositiveNumber, t.Int])` | compose refinements: `Schema.Int.pipe(Schema.greaterThanOrEqualTo(0), ...)` |
| `getEnumFromStringCodec(MyEnum)` | `Schema.Enums(MyEnum)` *(or `Schema.Literal(...values)`)* |

**Before — io-ts** (`strings.ts` + `numbers.ts`)

```ts
export const StringMatchingRegExp = (regExp: RegExp): t.Type<string> =>
  new t.Type(
    'StringMatchingRegExp',
    (u): u is string => t.string.is(u) && regExp.test(u),
    (u, c) =>
      pipe(
        t.string.validate(u, c),
        chain(str =>
          regExp.test(str) ? t.success(str) : t.failure(str, c, `Invalid input...`)
        )
      ),
    x => x
  );

export const PositiveNumber = t.brand(
  t.number,
  (x): x is t.Branded<number, PositiveBrand> => x >= 0,
  'Positive'
);
export const PositiveInteger = t.intersection([PositiveNumber, t.Int]);
```

**After — Effect `Schema`**

```ts
const StringMatching = (regExp: RegExp) => Schema.String.pipe(Schema.pattern(regExp));

const PositiveNumber = Schema.Number.pipe(
  Schema.greaterThanOrEqualTo(0),   // io-ts guard was `x >= 0` (inclusive)
  Schema.brand('Positive')
);
const PositiveInteger = Schema.Int.pipe(
  Schema.greaterThanOrEqualTo(0),
  Schema.brand('PositiveInteger')
);

// decode, mirroring io-ts `.decode` returning an Either:
const result = Schema.decodeUnknownEither(PositiveNumber)(-3);
//  Left -> formatted error via TreeFormatter.formatErrorSync(result.left)
```

- One declarative `.pipe(...)` of built-in refinements replaces the manual
  `new t.Type(is, validate, encode)` boilerplate.
- `Schema.brand` gives the same nominal-typing guarantee as `t.brand`.
- io-ts's `t.intersection([Positive, t.Int])` becomes a chain of refinements on the
  single `number` base type.
- Error reporting (io-ts's `PathReporter`) maps to `TreeFormatter` / `ArrayFormatter`
  from `effect/ParseResult`.

> ⚠️ Subtlety: `Schema.positive()` is strictly `> 0`, but the io-ts codec used
> `x >= 0`. The translation uses `greaterThanOrEqualTo(0)` to preserve exact semantics.

---

## 3. Custom monad wrappers → native `Either` / `Option`

`src/shared/esh.lib.fphelpers/` contains class-based adapters — `Validation<E, T>`,
`Maybe<T>`, `AsyncValidation`, `ReadonlyList` — that re-expose fp-ts (Monet-style)
methods. Effect ships these algebras as plain data-last modules designed for `pipe`,
so most of the wrapper layer simply disappears.

**`Validation<E, T>` → `Either`**

| Custom wrapper method | Effect |
|---|---|
| `Success(x)` / `Fail(e)` | `Either.right(x)` / `Either.left(e)` |
| `.map` / `.failMap` | `Either.map` / `Either.mapLeft` |
| `.flatMap` | `Either.flatMap` |
| `.bimap` | `Either.mapBoth` |
| `.cata(fFail, fSuccess)` | `Either.match({ onLeft, onRight })` |
| `.isSuccess` / `.isFail` | `Either.isRight` / `Either.isLeft` |
| `.successOrThrow` | `Either.getOrThrowWith` |
| `.apAccStrings` (accumulate errors) | accumulation helper / `Schema` / `Effect.validateAll` |

```ts
// Before:  Success(42).map(n => n + 1).cata(e => `fail ${e}`, n => `ok ${n}`)
// After:
pipe(
  Either.right(42),
  Either.map(n => n + 1),
  Either.match({ onLeft: e => `fail ${e}`, onRight: n => `ok ${n}` })
);
```

The wrapper's `apAccStrings` used an fp-ts string `Semigroup` so applicative `ap`
*concatenated* all failures instead of short-circuiting. `Either.flatMap`
short-circuits, so the demo replicates accumulation with a small helper that collects
every `Left` message and joins them with `, ` (in real Effect code you'd typically
reach for `Schema` or `Effect.validateAll`).

**`Maybe<T>` → `Option`**

| Custom wrapper method | Effect |
|---|---|
| `Some(x)` / `None()` | `Option.some(x)` / `Option.none()` |
| `fromNull` / `fromUndefined` | `Option.fromNullable` |
| `fromFalsy` | small wrapper over `Option.some`/`none` |
| `.map` / `.flatMap` / `.filter` | `Option.map` / `Option.flatMap` / `Option.filter` |
| `.cata(fNone, fSome)` | `Option.match({ onNone, onSome })` |
| `.orJust(d)` | `Option.getOrElse(() => d)` |
| `.orNull` / `.orUndefined` | `Option.getOrNull` / `Option.getOrUndefined` |
| `.isSome` / `.isNone` | `Option.isSome` / `Option.isNone` |
| `.orElseThrow` | `Option.getOrThrowWith` |

```ts
// Before:  fromNull(value).map(n => n * 2).orJust(-1)
// After:
pipe(
  Option.fromNullable(value),
  Option.map(n => n * 2),
  Option.getOrElse(() => -1)
);
```

**Takeaway:** the ~170-line `validation.ts` and ~138-line `maybe.ts` wrapper classes
(plus their async variants) collapse into thin usage of `effect`'s built-in `Either`
and `Option`, with `AsyncValidation` subsumed by `Effect` itself.

---

## Summary

| Concern | Today (fp-ts/io-ts + wrappers) | Effect |
|---|---|---|
| Async + error flow | `TaskEither`, manual `pipe/chain` | `Effect` + `Effect.gen` |
| Sync error values | custom `Validation` class over `Either` | native `Either` |
| Optional values | custom `Maybe` class over `Option` | native `Option` |
| Runtime validation | hand-written `io-ts` `t.Type` codecs | declarative `Schema` |
| Error reporting | `PathReporter` | `TreeFormatter` / `ArrayFormatter` |
| Concurrency / DI | roll-your-own | built-in fibers / `Layer` |

Run the demos and read them next to the originals in `src/` to see the mapping
in motion.

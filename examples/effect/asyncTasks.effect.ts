/**
 * Translation of the fp-ts `TaskEither` pipeline in `src/asyncTasks.ts` into Effect 3.x.
 *
 * fp-ts -> Effect conceptual mapping
 * ----------------------------------
 *   TaskEither<E, A>          ->  Effect<A, E>            (note the reversed type-param order!)
 *   tryCatch(thunk, onReject) ->  Effect.tryPromise({ try, catch })
 *   chainEitherK(f)           ->  Effect.flatMap of a pure Effect.succeed/Effect.fail
 *   chain(f)                  ->  Effect.flatMap (for an effectful step)
 *   mapLeft(f)                ->  Effect.mapError
 *   await te()                ->  Effect.runPromise / Effect.runPromiseExit
 *
 * In fp-ts an Either is the "left vs right" container; in Effect the analogous
 * runtime outcome of an Effect is an `Exit` (Success value vs Failure Cause).
 */

import { Cause, Effect, Exit, pipe } from 'effect';

// ---------------------------------------------------------------------------
// Building blocks (mirrors of the fp-ts functions)
// ---------------------------------------------------------------------------

/** Original: `Promise.reject('hello world')` — rejects with a non-Error value. */
function fakeAxiosGetReject(): Promise<unknown> {
  return Promise.reject('hello world');
}

/** A succeeding fetch so we can demonstrate the happy path through validate + followUp. */
function fakeAxiosGetResolve(): Promise<unknown> {
  return Promise.resolve('hello world');
}

/**
 * fp-ts: `validate(u): Either<Error, string>`.
 * Effect: a pure step returning `Effect.succeed` (Right) or `Effect.fail` (Left).
 */
function validate(u: unknown): Effect.Effect<string, Error> {
  return typeof u === 'string' && u.startsWith('h')
    ? Effect.succeed(u)
    : Effect.fail(new Error('not a string'));
}

/**
 * fp-ts: `followUp(str): TaskEither<Error, string>`.
 * Effect: same shape — `Effect.succeed` / `Effect.fail`.
 */
function followUp(str: string): Effect.Effect<string, Error> {
  return str.length > 5
    ? Effect.succeed(str)
    : Effect.fail(new Error('blubb'));
}

/**
 * fp-ts: `tryCatch(() => get(), reason => reason instanceof Error ? reason : new Error(...))`.
 * Effect: `Effect.tryPromise({ try, catch })`. The `catch` mirrors the rejection-mapping logic.
 */
function getAndCatch(get: () => Promise<unknown>): Effect.Effect<unknown, Error> {
  return Effect.tryPromise({
    try: () => get(),
    catch: (reason) =>
      reason instanceof Error ? reason : new Error(JSON.stringify(reason)),
  });
}

// ---------------------------------------------------------------------------
// Idiom 1: generator style (Effect.gen) — reads like async/await.
// ---------------------------------------------------------------------------

function pipelineGen(
  get: () => Promise<unknown>,
): Effect.Effect<string, string> {
  return pipe(
    Effect.gen(function* () {
      const raw = yield* getAndCatch(get); // tryCatch
      const valid = yield* validate(raw); // chainEitherK(validate)
      const result = yield* followUp(valid); // chain(followUp)
      return result;
    }),
    Effect.mapError((err) => err.message), // mapLeft(err => err.message)
  );
}

// ---------------------------------------------------------------------------
// Idiom 2: pipe + flatMap/mapError — a direct point-free translation of the
// fp-ts `pipe(tryCatch, chainEitherK, chain, mapLeft)` chain.
// ---------------------------------------------------------------------------

function pipelinePipe(
  get: () => Promise<unknown>,
): Effect.Effect<string, string> {
  return pipe(
    getAndCatch(get), // tryCatch
    Effect.flatMap(validate), // chainEitherK(validate)
    Effect.flatMap(followUp), // chain(followUp)
    Effect.mapError((err) => err.message), // mapLeft(err => err.message)
  );
}

// ---------------------------------------------------------------------------
// Runner: execute an Effect to an Exit and print success vs failure readably.
// `Exit` is the Effect analogue of the fp-ts `Either<string, string>` result.
// ---------------------------------------------------------------------------

async function runAndLog(
  label: string,
  effect: Effect.Effect<string, string>,
): Promise<void> {
  const exit = await Effect.runPromiseExit(effect);
  if (Exit.isSuccess(exit)) {
    console.log(`[${label}] SUCCESS (Right): ${JSON.stringify(exit.value)}`);
  } else {
    // exit.cause is a Cause<string>; Cause.pretty renders it readably.
    console.log(`[${label}] FAILURE (Left): ${Cause.pretty(exit.cause)}`);
  }
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

export async function main(): Promise<void> {
  console.log('=== Effect translation of fp-ts TaskEither pipeline ===\n');

  console.log('--- Failing run (fakeAxiosGet rejects "hello world") ---');
  await runAndLog('gen  / reject', pipelineGen(fakeAxiosGetReject));
  await runAndLog('pipe / reject', pipelinePipe(fakeAxiosGetReject));

  console.log('\n--- Succeeding run (fetch resolves "hello world") ---');
  await runAndLog('gen  / resolve', pipelineGen(fakeAxiosGetResolve));
  await runAndLog('pipe / resolve', pipelinePipe(fakeAxiosGetResolve));

  console.log('\n=== done ===');
}

// run directly: npx tsx examples/effect/asyncTasks.effect.ts
if (require.main === module) {
  void main();
}

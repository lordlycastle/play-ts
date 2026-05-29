/**
 * Translating io-ts codecs (from src/shared/io-ts-utils/) into Effect `Schema`.
 *
 * Mapping cheat-sheet (io-ts -> Effect Schema):
 *   t.Type<A>                       -> Schema.Schema<A>
 *   codec.decode(u): Either<...>    -> Schema.decodeUnknownEither(schema)(u): Either<...>
 *   t.string                        -> Schema.String
 *   t.number                        -> Schema.Number
 *   t.Int                           -> Schema.Int
 *   custom refinement via t.refinement/validate -> Schema.String.pipe(Schema.filter / Schema.pattern / ...)
 *   t.brand(codec, guard, name)     -> schema.pipe(Schema.brand("Name"))
 *   t.intersection([a, b])          -> a.pipe(...b refinements) (compose refinements on one base type)
 *   enum-from-string codec          -> Schema.Enums(MyEnum)  (or Schema.Literal(...values))
 *
 * Run with: npx tsx examples/effect/codecs.effect.ts
 */

import { Either, Schema } from "effect";
import { TreeFormatter } from "effect/ParseResult";

// ---------------------------------------------------------------------------
// Small helper: decode an unknown value and pretty-print the Either result,
// mirroring io-ts's `codec.decode(u)` which returns an `Either<Errors, A>`.
// ---------------------------------------------------------------------------
const tryDecode = <A, I>(label: string, schema: Schema.Schema<A, I>, input: unknown): void => {
  // Schema.decodeUnknownEither is the direct analogue of io-ts `codec.decode`.
  const result = Schema.decodeUnknownEither(schema)(input);

  Either.match(result, {
    onLeft: (error) =>
      // TreeFormatter renders a human-readable error tree (like io-ts PathReporter).
      console.log(`  [FAIL] ${label}(${JSON.stringify(input)}) ->\n${TreeFormatter.formatErrorSync(error)
        .split("\n")
        .map((l) => `         ${l}`)
        .join("\n")}`),
    onRight: (value) =>
      console.log(`  [OK]   ${label}(${JSON.stringify(input)}) -> ${JSON.stringify(value)}`),
  });
};

// ===========================================================================
// 1. strings.ts: StringMatchingRegExp + BasicEmailRegExp
//
//   io-ts:
//     StringMatchingRegExp(re) = t.string refined by `re.test(str)`
//     BasicEmailRegExp = StringMatchingRegExp(/.../)
//
//   Effect: Schema.String.pipe(Schema.pattern(re))
// ===========================================================================

/** io-ts `StringMatchingRegExp(regExp)` -> Effect pattern schema. */
const StringMatching = (regExp: RegExp): Schema.Schema<string> =>
  Schema.String.pipe(Schema.pattern(regExp));

/** io-ts `BasicEmailRegExp` -> same regex, expressed as an Effect pattern schema. */
const BasicEmail = StringMatching(/^[\w_\-.]+@[\w_\-.]+[.][a-zA-Z]+$/);

const demoStrings = (): void => {
  console.log("== 1. StringMatchingRegExp / BasicEmailRegExp ==");

  const HexColor = StringMatching(/^#[0-9a-fA-F]{6}$/);
  tryDecode("StringMatching(#hex)", HexColor, "#ff8800"); // success
  tryDecode("StringMatching(#hex)", HexColor, "orange"); // failure

  tryDecode("BasicEmail", BasicEmail, "ada@example.com"); // success
  tryDecode("BasicEmail", BasicEmail, "not-an-email"); // failure
  console.log("");
};

// ===========================================================================
// 2. numbers.ts: PositiveNumber + PositiveInteger (branded)
//
//   io-ts:
//     PositiveNumber  = t.brand(t.number, x => x >= 0, 'Positive')
//     PositiveInteger = t.intersection([PositiveNumber, t.Int])
//
//   Effect: refine with greaterThanOrEqualTo(0) to match `x >= 0`, then brand.
//   (Schema.positive() means strictly > 0; the io-ts guard is `>= 0`, so we use
//    greaterThanOrEqualTo(0) to keep identical semantics.)
// ===========================================================================

/** io-ts `t.brand(t.number, x => x >= 0, 'Positive')`. */
const PositiveNumber = Schema.Number.pipe(
  Schema.greaterThanOrEqualTo(0),
  Schema.brand("Positive"),
);

/**
 * io-ts `t.intersection([PositiveNumber, t.Int])`.
 * In Effect we compose the refinements on the single base `number` type:
 * start from Int, add the >= 0 constraint, then brand.
 */
const PositiveInteger = Schema.Int.pipe(
  Schema.greaterThanOrEqualTo(0),
  Schema.brand("PositiveInteger"),
);

const demoNumbers = (): void => {
  console.log("== 2. PositiveNumber / PositiveInteger (branded) ==");

  tryDecode("PositiveNumber", PositiveNumber, 12.5); // success
  tryDecode("PositiveNumber", PositiveNumber, -3); // failure

  tryDecode("PositiveInteger", PositiveInteger, 7); // success
  tryDecode("PositiveInteger", PositiveInteger, 7.5); // failure (not an integer)
  tryDecode("PositiveInteger", PositiveInteger, -2); // failure (negative)
  console.log("");
};

// ===========================================================================
// 3. enum.ts: getEnumFromStringCodec
//
//   io-ts: validates that a string is one of an enum's *values*.
//   Effect: Schema.Enums(MyEnum) does exactly this for a TS enum.
//   (Schema.Literal(...values) is the equivalent union alternative.)
// ===========================================================================

enum Direction {
  North = "NORTH",
  South = "SOUTH",
  East = "EAST",
  West = "WEST",
}

/** io-ts `getEnumFromStringCodec(Direction)` -> Schema.Enums(Direction). */
const DirectionFromString = Schema.Enums(Direction);

/** Literal-union alternative, equivalent in behaviour. */
const DirectionLiteral = Schema.Literal("NORTH", "SOUTH", "EAST", "WEST");

const demoEnum = (): void => {
  console.log("== 3. getEnumFromStringCodec (Schema.Enums / Schema.Literal) ==");

  tryDecode("DirectionFromString", DirectionFromString, "EAST"); // success
  tryDecode("DirectionFromString", DirectionFromString, "UP"); // failure

  tryDecode("DirectionLiteral", DirectionLiteral, "WEST"); // success
  tryDecode("DirectionLiteral", DirectionLiteral, "down"); // failure
  console.log("");
};

// ===========================================================================
// Contract entry point.
// ===========================================================================
export async function main(): Promise<void> {
  demoStrings();
  demoNumbers();
  demoEnum();
}

if (require.main === module) {
  void main();
}

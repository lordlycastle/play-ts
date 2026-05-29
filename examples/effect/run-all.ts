/**
 * Runs every Effect-TS demo in this folder sequentially.
 *
 *   npm run example:effect
 *   # or directly:
 *   npx tsx examples/effect/run-all.ts
 *
 * Each demo file exports `main(): Promise<void>` and is a runnable, side-by-side
 * translation of existing fp-ts / io-ts code in `src/`. See ../../COMPARISON.md.
 */
import { main as asyncTasks } from './asyncTasks.effect';
import { main as codecs } from './codecs.effect';
import { main as validationMaybe } from './validationMaybe.effect';

const section = (title: string): void => {
  console.log('\n' + '='.repeat(72));
  console.log(title);
  console.log('='.repeat(72) + '\n');
};

async function main(): Promise<void> {
  section('1/3  asyncTasks.effect.ts  (fp-ts TaskEither -> Effect)');
  await asyncTasks();

  section('2/3  codecs.effect.ts  (io-ts codecs -> Effect Schema)');
  await codecs();

  section('3/3  validationMaybe.effect.ts  (custom Validation/Maybe -> Either/Option)');
  await validationMaybe();
}

if (require.main === module) {
  void main();
}

export { main };

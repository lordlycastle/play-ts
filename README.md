# play-ts

Playground for TS. Works with IntelliJ & VSCode!

## Toolchain

The project builds and ships on the current **stable** TypeScript (6.x):

```sh
yarn build          # emits CommonJS (build/main) + ESM (build/module)
yarn type-check     # fast type-only check of both configs, no emit
```

### TypeScript 7 (native Go compiler) readiness

TypeScript 7 replaces the JavaScript compiler with a native Go port
(`tsgo`). This repo already type-checks clean under it. You can verify
against the latest native preview without changing the pinned compiler:

```sh
yarn type-check:native   # runs tsgo on both configs via npx
```

Notes on the migration to the native compiler:

- `moduleResolution: "node"` (node10) and `esModuleInterop: false` are
  removed in TS 7; this project uses `node16` resolution and interop.
- `skipLibCheck` is enabled so third-party declaration files that use
  heavy type-level constructs (io-ts, ts-toolbelt) don't fail the build
  while our own sources stay strictly checked.

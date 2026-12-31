# Contributing to Flow IDE

Thank you for your interest in contributing to **Flow IDE**. Whether you are fixing a bug, adding a new microcontroller board or component package, improving documentation, or proposing a feature, your help is welcome.

For detailed architecture guides and step-by-step extension recipes, see **[`docs/CONTRIBUTING_AND_EXTENDING.md`](docs/CONTRIBUTING_AND_EXTENDING.md)**.

## Quick Setup

```bash
git clone https://github.com/MaxonXOXO/Flow-programmer.git
cd Flow-programmer
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Ways to Contribute

- **Bug Reports:** Open an issue using the **Bug Report** template with reproduction steps, board/target details, and diagnostics output if applicable.
- **New Boards & Components:** Follow the guides in [`docs/CONTRIBUTING_AND_EXTENDING.md`](docs/CONTRIBUTING_AND_EXTENDING.md) to add canonical board definitions in `lib/registry/boards/` or component packages in `flow-packages/`.
- **Compiler Backends:** Implement `CompilerBackend` in `lib/compiler/backend/` and register it in `registry.ts` (see [`docs/CODE_GENERATION.md`](docs/CODE_GENERATION.md)).
- **Documentation & Examples:** Fix typos, clarify guides, or share example `.flowpkg.json` subflows.

## Before Opening a Pull Request

1. Create a feature branch from `master`.
2. Run the TypeScript type check:
   ```bash
   npx tsc --noEmit
   ```
3. Run the relevant automated test suites under `scratch/`:
   ```bash
   npx --yes tsx scratch/test-compiler.ts
   npx --yes tsx scratch/test-reverse-compiler.ts
   npx --yes tsx scratch/test-target-aware-backends.ts
   npx --yes tsx scratch/test-simulation-engine.ts
   ```
4. Keep commits focused and descriptive. For UI changes, include a screenshot or short GIF in the PR description.

## Code of Conduct

All contributors are expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).

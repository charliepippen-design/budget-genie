# Functional audit: number check

Used for `FUNCTIONAL_AUDIT.md` (branch `fix/functional-pass`).

- `scenarios.json`: three hypothetical crypto-casino launch plans (inputs only, not benchmarks).
- `run-engine.ts`: feeds them to the app's active engine and writes `engine-out.json`.
- `hand_calc.py`: independent calculation (imports no app code) and comparison with `engine-out.json`.

```sh
npx vite-node scripts/functional-audit/run-engine.ts scripts/functional-audit/scenarios.json
cd scripts/functional-audit && python3 hand_calc.py   # prints the differences, writes comparison.md
```

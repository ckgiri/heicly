# Contributing to heicly

Run `npm install`, then `npm run check` for lint, formatting, types, unit tests and package checks.

- `npm run test:browser` tests Chromium, Firefox and WebKit. Install them once with `npx playwright-core install chromium firefox webkit`.
- `src/encode.browser.ts` and `src/encode.node.ts` hold the platform code. `package.json` picks one through the `#encode` import.
- `scripts/fixtures.py` makes the test photos. Please do not add photos that you did not make yourself.

To release, update the version in `package.json` and `CHANGELOG.md`, commit, and push a tag such as `v1.0.1`. The release workflow publishes to npm.

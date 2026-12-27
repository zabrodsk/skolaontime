# Přidej se

Začni v ukázce. Nemusíš mít účet ve Škole Online. Opravy češtiny, přístupnosti a příklady ze školního dne jsou vítané.

## První změna

1. Vyber jeden případ, který umíš popsat jednou větou. Třeba „po odpadlé hodině se má ukázat až další skutečná výuka“.
2. Vytvoř smyšlený test v [iOS/Tests](iOS/Tests) nebo [Agent/test](Agent/test). Společná data uprav ve [scripts/demo.mjs](scripts/demo.mjs) a vygeneruj pomocí `node scripts/demo.mjs`.
3. Oprav chování a spusť příslušné kontroly. V pull requestu popiš, co uvidí spolužák.

## Local checks

Use a recent Xcode with the iOS 26 SDK or newer, XcodeGen, and Node.js 24. Build the client without signing. The layout check is optional and uses a Mac Catalyst test host.

```sh
swift test --package-path iOS -j 4
./scripts/build-ios.sh
./scripts/test-layouts.sh
npm ci --prefix Agent
npm run check --prefix Agent
node scripts/check-public.mjs
```

The public schema check is separate. Run `npm run contract --prefix Agent` only when you want to contact the published API schema. CI uses local fixtures for school data.

## Boundaries

Keep the school integration read-only. Add tests for cancellation, missing modules, relogin and the Prague date boundary when they affect your change. Preserve consent before enabling an alert destination. Keep the sample offline. The public file check is a guardrail, so review the entire staged diff yourself too. See [SECURITY.md](SECURITY.md) for private reporting.

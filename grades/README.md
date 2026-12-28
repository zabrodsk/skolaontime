# Kalkulačka známek

**[kalkulackaznamek.pages.dev](https://kalkulackaznamek.pages.dev/)**

Web zdarma pro výpočet váženého průměru. Známky napíšeš ručně, nebo je načteš z Bakalářů či Školy Online. Druhá část projektu [Škola OnTime](../README.md).

Jméno, adresa a odkazy jsou v [brand.json](brand.json), texty stránek v [scripts/pages.mjs](scripts/pages.mjs). Sestavení z nich vygeneruje hotové HTML pro každou stránku, mapu webu i stránku 404. Při změně textu uprav i datum `updated`. Snímek v reklamě je skutečná obrazovka aplikace Škola OnTime se smyšlenými daty.

## Spuštění

```sh
cd grades
npm ci
npm run dev
```

`npm run check` spustí kontrolu typů, testy a sestavení. Výsledek ve složce `dist` jsou statické soubory pro libovolný hosting s HTTPS. Žádný server ani databázi nepotřebuje. Web běží na Cloudflare Pages, novou verzi nahraješ příkazem `npx wrangler pages deploy dist --project-name kalkulackaznamek --branch main`.

## Co umí

- Import z Bakalářů s hledáním ve 2 780 školách a ze Školy Online včetně výběru dítěte v rodičovském účtu
- Ruční zadání známek a vah, i pro víc předmětů
- Vážený průměr, mínusy, body a procenta
- Co když dostanu, co když se známka nepočítá a co potřebuju na vysněnou známku
- Odhad průměru na vysvědčení a vyznamenání
- Upozornění, když průměr nesedí s číslem, které ukazuje škola

## Kam jdou data

Prohlížeč mluví přímo se serverem školy. Heslo se pošle jednou při přihlášení a neukládá se. Známky a přihlašovací token zůstávají jen v paměti stránky a zmizí po jejím zavření nebo obnovení. Když si žák zapne „Pamatovat si mě“, uloží se do `localStorage`, dokud se neodhlásí. Ručně zadané známky jsou v `localStorage` vždy, dokud je nesmaže. Web nemá měření návštěvnosti ani cizí skripty. Reklama vede jen na Školu OnTime.

Provozovatel hostingu vidí běžné přístupy ke stránce, ne známky ani přihlášení.

## Na čem to závisí

- Bakaláři: rozhraní popsané [komunitou](https://github.com/bakalari-api/bakalari-api-v3), ne výrobcem. Školní server musí povolit čtení z jiné domény. Při kontrole v prosinci 2026 to povolilo 28 z 30 náhodně vybraných škol, zbylé dvě neodpověděly.
- Škola Online: [veřejně popsané API](https://aplikace.skolaonline.cz/solapi/swagger/v1/swagger.json) a stejné přihlášení jako Škola OnTime.
- Přihlášení přes Microsoft nebo Google nefunguje, je potřeba jméno a heslo do školního systému.

Seznam škol je kopie veřejného adresáře Bakalářů. Obnovíš ho příkazem `npm run schools`, který vynechá nefunkční domény a adresy sdílené školami z různých měst. Spouštěj ho pravidelně: propadlou školní doménu si může kdokoli koupit a sbírat na ní hesla.

Projekt nevydávají ani neschvalují Bakaláři nebo Škola Online. [MIT](../LICENSE)

![Škola OnTime. Kam po zvonění? Angličtina v A 308 za 7 minut a 42 sekund.](brand/cover.svg)

# Škola OnTime

**Kam jdeš po zvonění? Stačí mrknout na zamčený iPhone.** Aplikace načítá rozvrh ze Školy Online. Když po fyzice zůstáváš v B 204, telefon kvůli přesunu nepípne. Když jdeš na angličtinu do A 308, upozorní tě už o přestávce.

[Vyzkoušet ukázku](#ukázka-bez-hesla) · [Instalace](docs/iphone.md) · [MCP pro agenty](docs/mcp.md) · [Soukromí](docs/privacy.md) · [English](docs/en.md)

Nezávislý open-source klient pro iOS 18 a novější. Škola Online ani její provozovatel tento projekt nevydávají. Aplikace čte školní údaje, vlastní úkoly zůstávají na telefonu.

## Ukázka bez hesla

Stáhni zdrojové soubory přes **Code → Download ZIP**, rozbal je a otevři [site/index.html](site/index.html) v prohlížeči. Klikni na **Změnit učebnu**. Uvidíš modelovou situaci na zamčeném displeji. Všechno běží místně, včetně písem.

Na Macu můžeš otevřít [iOS/SkolaOnTime.xcodeproj](iOS/SkolaOnTime.xcodeproj) v Xcode 26 nebo novějším, vybrat simulátor iPhonu a stisknout **⌘R**. Aplikace se při prvním spuštění otevře ve smyšleném školním dni.

## Tři různé situace

| Co se děje | Co uvidíš |
| --- | --- |
| Škola přepíše místnost | Po další úspěšné kontrole přijde předmět, čas a změna z B 204 do A 308. |
| Rozvrh se nezměnil, ale stěhuješ se | Upozornění na přesun podle posledního rozvrhu, i bez internetu. |
| Potřebuješ vědět, kolik zbývá | Živá aktivita s číslem učebny a odpočtem. Na iOS 26+ lze při otevření aplikace naplánovat nejbližší hodinu. |

Klepni na zvonek na kartě **Dnes** a zapni si, co potřebuješ. iOS rozhoduje o časech kontrol na pozadí. Přístup k čerstvým údajům vyžaduje internet. [Jak fungují upozornění](docs/iphone.md)

V aplikaci najdeš taky týdenní rozvrh, známky s výpočtem potřebné známky, odhad absence, úkoly, testy a zprávy. Omluvenky a odevzdávání úkolů řeš ve Škole Online.

## Škola pro vlastní nástroje

Devět nástrojů MCP umí číst vybrané části školního účtu. Například „Jakou známku s váhou 3 potřebuju z matiky na průměr 1,5?“ Ukázku spustíš s Node.js 24.

```sh
cd Agent
npm ci
npm run build
node dist/skolaontime.mjs today --demo
node scripts/listen.mjs --demo
```

[Zapojení do MCP klienta a události `school.changed`](docs/mcp.md) · [Přispět do projektu](CONTRIBUTING.md) · [Nahlásit problém soukromě](SECURITY.md)

## Kalkulačka známek

**[kalkulacka-znamek.pages.dev](https://kalkulacka-znamek.pages.dev/)** je samostatný web zdarma ([zdrojový kód](grades/README.md)). Načte známky z Bakalářů nebo Školy Online a spočítá, co s průměrem udělá další písemka.

## Stav projektu

Zdrojová verze pro vlastní sestavení. Testy používají smyšlená data. Funkčnost skutečného přihlášení závisí na škole a dostupnosti API. Projekt neobsahuje podepsanou aplikaci, účet ani přednastaveného příjemce.

[MIT](LICENSE) · [Písma a vizuální identita](brand/README.md)

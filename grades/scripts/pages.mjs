// All text on the site. One template (index.html) is filled for every page, in dev and at build time.
import { readFileSync } from 'node:fs'

export const brand = JSON.parse(readFileSync(new URL('../brand.json', import.meta.url), 'utf8'))
const law = {
  basic: 'https://www.zakonyprolidi.cz/cs/2005-48#p16',
  high: 'https://www.zakonyprolidi.cz/cs/2005-13#p3',
}
const password = [
  'Kam jde moje heslo?',
  'Z prohlížeče rovnou na server Bakalářů nebo Školy Online. Náš server mezi tím není, protože žádný nemáme. Heslo nikam neukládáme.',
]
const independent = [
  'Patří to Bakalářům nebo Škole Online?',
  'Ne. Je to nezávislý projekt zdarma. Ani jedna firma ho nevydává ani neschvaluje. O známkách na vysvědčení rozhoduje učitel.',
]
const microsoft = [
  'Přihlašuju se přes Microsoft. Půjde to?',
  'Ne, potřebuješ jméno a heslo přímo do Bakalářů. Jestli je nemáš, požádej o ně školu, nebo známky napiš ručně.',
]

export const pages = [
  {
    path: '',
    link: 'Kalkulačka známek',
    tool: 'grades',
    ad: true,
    updated: '2026-12-28',
    title: 'Kalkulačka známek: průměr známek podle váhy online',
    description:
      'Spočítej si průměr známek podle váhy a zjisti, jakou známku potřebuješ. Napiš je ručně, nebo je načti z Bakalářů či Školy Online. Zdarma.',
    h1: brand.name,
    lead: 'Zdarma a bez registrace',
    faq: [
      [
        'Jak se počítá průměr známek s váhou?',
        'Každá známka se vynásobí svojí vahou, všechno se sečte a vydělí součtem vah. Mínus přidává půl stupně, takže 2- je 2,5. Příklad krok za krokem najdeš na stránce <a href="/vazeny-prumer/">vážený průměr</a>.',
      ],
      [
        'Jak zjistím, jakou známku potřebuju?',
        'Napiš svoje známky, nastav váhu příští písemky a u Chci mít vyber známku na vysvědčení. Kalkulačka ti řekne, co stačí. Počítá s tím, že od x,50 vychází horší známka.',
      ],
      password,
      [
        'Proč škola ukazuje jiný průměr?',
        'Některé školy počítají mínusy, body nebo zvláštní známky po svém. Když nám po načtení vyjde něco jiného, uvidíš obě čísla.',
      ],
      independent,
    ],
  },
  {
    path: 'bakalari/',
    link: 'Průměr známek v Bakalářích',
    tool: 'grades',
    system: 'bakalari',
    updated: '2026-12-28',
    title: 'Bakaláři: průměr známek a kalkulačka s váhami',
    description:
      'Načti si známky z Bakalářů a zkus, co s průměrem udělá další písemka. Uvidíš i to, jakou známku potřebuješ. Zdarma, heslo jde rovnou škole.',
    h1: 'Průměr známek v Bakalářích',
    lead: 'Načti známky ze své školy, nebo je napiš ručně',
    body: `
<h2>Jak načíst známky z Bakalářů</h2>
<ol>
<li>Klepni na Načíst z Bakalářů a najdi svou školu podle názvu nebo města.</li>
<li>Přihlas se stejným jménem a heslem jako do Bakalářů.</li>
<li>Vyber předmět a zkus přidat známku. Skutečné známky ve škole se tím nezmění.</li>
</ol>
<p>Když svou školu v seznamu nenajdeš, vlož adresu, na které se do Bakalářů přihlašuješ.</p>
<h2>Jak Bakaláři počítají průměr</h2>
<p>Průměr v Bakalářích je <a href="/vazeny-prumer/">vážený</a>. Známka s vahou 10 ho posune desetkrát víc než známka s vahou 1. Mínus přidává půl stupně, takže 3- se počítá jako 3,5. Trojka s vahou 5, 3- s vahou 3 a dvojka s vahou 3 dají dohromady 2,86.</p>
<p>U předmětů na body se sečtou získané body a vydělí se maximem. Známky bez číselné hodnoty, třeba N, se do průměru nepočítají.</p>
<h2>Předvídač v Bakalářích a tahle kalkulačka</h2>
<p>Bakaláři mají vlastní předvídač známek, škola ho ale může u předmětu vypnout. Tady zkoušíš známky vždycky. Navíc můžeš některou známku vynechat a hned vidíš, co potřebuješ na jedničku.</p>`,
    faq: [microsoft, password, independent],
  },
  {
    path: 'skola-online/',
    link: 'Průměr známek ve Škole Online',
    tool: 'grades',
    system: 'skolaonline',
    ad: true,
    updated: '2026-12-28',
    title: 'Škola Online: průměr známek a kalkulačka s váhami',
    description:
      'Načti si známky ze Školy Online a zjisti, jaký budeš mít průměr po další písemce a co potřebuješ na jedničku. Zdarma, pro žáky i rodiče.',
    h1: 'Průměr známek ve Škole Online',
    lead: 'Načti známky ze svého účtu, nebo je napiš ručně',
    body: `
<h2>Jak načíst známky ze Školy Online</h2>
<ol>
<li>Klepni na Načíst ze Školy Online.</li>
<li>Přihlas se svým žákovským nebo rodičovským účtem.</li>
<li>Rodič s více dětmi si vybere, čí známky chce vidět.</li>
</ol>
<p>Načtou se známky z aktuálního pololetí i s váhami. Pak zkoušíš, co s průměrem udělá další známka. Ve škole se tím nic nezmění.</p>
<h2>Jak se průměr počítá</h2>
<p>Škola Online u známky uvádí váhu a hodnotu do průměru, a z nich počítáme <a href="/vazeny-prumer/">vážený průměr</a>. Známka, která hodnotu do průměru nemá, ho neovlivní. Předměty hodnocené body nebo procenty ukazujeme v procentech.</p>
<p>U každého předmětu porovnáme výsledek s průměrem ze školy. Když se liší, uvidíš obě čísla.</p>`,
    faq: [password, independent],
  },
  {
    path: 'vazeny-prumer/',
    link: 'Jak vypočítat vážený průměr',
    tool: 'grades',
    ad: true,
    updated: '2026-12-28',
    title: 'Vážený průměr známek: výpočet, vzorec a kalkulačka',
    description:
      'Jak vypočítat vážený průměr známek krok za krokem. Vzorec, příklad s váhami, rozdíl proti aritmetickému průměru, vzorec do Excelu a kalkulačka.',
    h1: 'Vážený průměr známek',
    lead: 'Napiš známky a jejich váhy, průměr se spočítá sám',
    body: `
<h2>Jak vypočítat vážený průměr</h2>
<ol>
<li>Každou známku vynásob její vahou.</li>
<li>Výsledky sečti.</li>
<li>Součet vyděl součtem všech vah.</li>
</ol>
<p class="formula">(známka × váha + známka × váha + …) ÷ součet vah</p>
<h2>Příklad</h2>
<table>
<thead><tr><th>Známka</th><th>Váha</th><th>Známka × váha</th></tr></thead>
<tbody><tr><td>1</td><td>3</td><td>3</td></tr><tr><td>2- (2,5)</td><td>5</td><td>12,5</td></tr><tr><td>1</td><td>4</td><td>4</td></tr></tbody>
<tfoot><tr><th>Součet</th><td>12</td><td>19,5</td></tr></tfoot>
</table>
<p>19,5 ÷ 12 = 1,625. Vážený průměr je po zaokrouhlení <strong>1,63</strong>.</p>
<h2>Vážený a aritmetický průměr</h2>
<p>Aritmetický průměr bere všechny známky stejně. U stejného příkladu vyjde (1 + 2,5 + 1) ÷ 3 = 1,50. Vážený průměr je horší, protože 2- má největší váhu. Když mají všechny známky stejnou váhu, vyjdou oba průměry stejně.</p>
<h2>Co je váha známky</h2>
<p>Váha říká, jak moc známka ovlivní průměr. Nastavuje ji učitel nebo škola, takže čtvrtletní práce mívá větší váhu než aktivita v hodině. Jednotná tabulka vah pro všechny školy neexistuje.</p>
<h2>Vážený průměr v Excelu</h2>
<p>Známky dej do sloupce A, váhy do sloupce B a použij vzorec:</p>
<p class="formula">=SOUČIN.SKALÁRNÍ(A2:A4;B2:B4)/SUMA(B2:B4)</p>
<p>V anglickém Excelu se funkce jmenují SUMPRODUCT a SUM. Mínusy zapiš jako půl stupně, tedy 2,5 místo 2-.</p>`,
    faq: [],
  },
  {
    path: 'procenta-na-znamky/',
    link: 'Procenta na známky',
    tool: 'percent',
    ad: true,
    updated: '2026-12-28',
    title: 'Procenta na známky: převod bodů a procent na známku',
    description:
      'Převeď body z písemky na procenta a známku. Hranice si nastavíš podle své školy a hned vidíš, kolik bodů je potřeba na jedničku. Zdarma.',
    h1: 'Procenta na známky',
    lead: 'Zadej body z písemky a uprav hranice podle své školy',
    body: `
<h2>Jak převést body na procenta</h2>
<p>Získané body vyděl maximem a vynásob stem. Za 17 bodů z 20 je to 17 ÷ 20 × 100 = 85 %.</p>
<h2>Jaká je stupnice procent na známky</h2>
<p>Jedna stupnice pro všechny školy neexistuje. Hranice určuje škola v pravidlech pro hodnocení, často i učitel pro konkrétní předmět. Hodnoty 90, 75, 50 a 25 % jsou v kalkulačce jen příklad. Přepiš je na svoje a prohlížeč si je zapamatuje.</p>
<p>Když máš známky s váhami, spočítej si z nich <a href="/">průměr známek</a>.</p>`,
    faq: [],
  },
  {
    path: 'vyznamenani/',
    link: 'Průměr na vyznamenání',
    tool: 'honours',
    ad: true,
    updated: '2026-12-28',
    title: 'Průměr na vyznamenání: kalkulačka vysvědčení',
    description:
      'Jaký musí být průměr na vyznamenání? Nejvýš 1,5 a žádná známka horší než 2. Spočítej si průměr vysvědčení a zjisti, jestli ti to vychází.',
    h1: 'Průměr na vyznamenání',
    lead: 'Napiš, kolik máš na vysvědčení jedniček, dvojek a dalších známek',
    body: `
<h2>Jaký musí být průměr na vyznamenání</h2>
<p>Na základní i střední škole platí tři podmínky zároveň:</p>
<ul>
<li>průměr z povinných předmětů je nejvýš 1,5</li>
<li>v žádném povinném předmětu nemáš horší známku než 2</li>
<li>chování máš velmi dobré, tedy za 1</li>
</ul>
<p>Pravidla jsou ve <a href="${law.basic}" rel="noopener">vyhlášce č. 48/2005 Sb., § 16</a> pro základní školy a ve <a href="${law.high}" rel="noopener">vyhlášce č. 13/2005 Sb., § 3</a> pro střední školy. V uměleckých oborech skupiny 82 je navíc potřeba jednička z odborných předmětů, které určuje rámcový vzdělávací program.</p>
<h2>Kolik dvojek můžu mít</h2>
<p>Když nemáš nic horšího než 2, může být dvojek nejvýš polovina.</p>
<table>
<thead><tr><th>Povinných předmětů</th><th>Nejvíc dvojek</th></tr></thead>
<tbody><tr><td>10</td><td>5</td></tr><tr><td>11</td><td>5</td></tr><tr><td>12</td><td>6</td></tr><tr><td>13</td><td>6</td></tr><tr><td>14</td><td>7</td></tr><tr><td>15</td><td>7</td></tr></tbody>
</table>
<h2>Co se do průměru nepočítá</h2>
<p>Nepovinné předměty a známka z chování. Chování ale musí být velmi dobré, jinak vyznamenání není ani s průměrem 1,0. Pokud škola hodnotí slovně, řídí se vlastními pravidly.</p>
<p>Ještě nevíš, jaké známky dostaneš? Zkus je odhadnout v <a href="/">kalkulačce známek</a>.</p>`,
    faq: [],
  },
]

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const text = (s) => s.replace(/<[^>]+>/g, '')
export const address = (page) => brand.url + page.path
export const pageAt = (url) => pages.find((p) => '/' + p.path === url.split(/[?#]/)[0].replace(/([^/])$/, '$1/')) ?? pages[0]

function data(page) {
  const app = {
    '@type': 'WebApplication',
    '@id': address(page) + '#app',
    name: page.h1,
    url: address(page),
    description: page.description,
    inLanguage: 'cs',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'CZK' },
  }
  const graph = [app]
  if (page.path)
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: brand.name, item: brand.url },
        { '@type': 'ListItem', position: 2, name: page.h1, item: address(page) },
      ],
    })
  else graph.unshift({ '@type': 'WebSite', '@id': brand.url + '#web', name: brand.name, url: brand.url, inLanguage: 'cs' })
  if (page.faq.length)
    graph.push({
      '@type': 'FAQPage',
      mainEntity: page.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: text(a) } })),
    })
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')
}

const head = (p) => `<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<meta name="robots" content="max-image-preview:large">
<link rel="canonical" href="${address(p)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${address(p)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="cs_CZ">
<meta property="og:site_name" content="${esc(brand.name)}">
<meta property="og:image" content="${brand.url}nahled.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Kalkulačka známek s váženým průměrem 1,63">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${data(p)}</script>`

const header = (p) =>
  `<header>${p.path ? `<nav aria-label="Drobečková navigace"><a href="/">${brand.name}</a></nav>` : ''}<h1>${p.path ? p.h1 : `<a href="/">${p.h1}</a>`}</h1><p>${p.lead}</p></header>`

const ad = `<aside class="ad" aria-label="Reklama na aplikaci Škola OnTime">
<div>
<small>Reklama</small>
<h2>Chceš rychlejší a lepší appku na Školu Online?</h2>
<p>Škola OnTime ti ukáže rozvrh, učebny, úkoly, známky i absenci. Další hodinu vidíš rovnou na zamčeném iPhonu.</p>
<a class="button" href="${brand.ontime}" target="_blank" rel="noopener">Zobrazit Škola OnTime</a>
<p class="fine">Neoficiální appka, zdarma. Zatím není v App Storu, nainstaluješ ji z Macu.</p>
</div>
<div class="phone">
<img src="/skola-ontime.webp" width="780" height="1688" loading="lazy" decoding="async" alt="Aplikace Škola OnTime: právě běží fyzika v učebně B 204, pod ní zbytek dnešních hodin a úkoly.">
<span class="status" aria-hidden="true">10:17<i></i></span>
</div>
</aside>`

const below = (p) => {
  const article = p.body ? `<article class="text">${p.body}\n</article>` : ''
  const faq = p.faq.length
    ? `<section class="text questions"><h2>Časté otázky</h2>${p.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('\n')}</section>`
    : ''
  const more = `<nav class="text more" aria-labelledby="more"><h2 id="more">Další kalkulačky a návody</h2><ul>${pages
    .filter((o) => o !== p)
    .map((o) => `<li><a href="/${o.path}">${o.link}</a></li>`)
    .join('')}</ul></nav>`
  // The reader came for the answer on guide pages, so the ad waits until after the text there.
  return (p.path ? [article, faq, p.ad ? ad : '', more] : [ad, faq, more]).filter(Boolean).join('\n')
}

export function fill(html, page, app = '') {
  const parts = { head: head(page), header: header(page), below: below(page), source: brand.source, app, tool: page.tool, system: page.system ?? '' }
  return html.replace(/<!--\[(\w+)\]-->|\{\{(\w+)\}\}/g, (_, a, b) => {
    const value = parts[a ?? b]
    if (value === undefined) throw new Error('Unknown slot ' + (a ?? b))
    return value
  })
}

# Kam jdou data

Ukázka používá [smyšlený týden](../Shared/Demo.json). Aplikace ani webová ukázka neobsahují měření návštěvnosti nebo reklamy. Webová ukázka nepřijímá přihlašovací údaje.

Po přihlášení telefon a Mac komunikují přímo s [API Školy Online](https://aplikace.skolaonline.cz/solapi/swagger/v1/swagger.json). Přihlášení vychází z veřejně dostupného [klienta pro Python](https://pypi.org/project/skolaonline/). Používej jen vlastní oprávněný účet. Podpora závisí na nastavení školy a dostupnosti API.

- **iPhone** ukládá přístupové údaje do Klíčenky a neukládá heslo. Školní data drží v paměti. Upozornění si pamatují otisky změn a pro porovnání také místnosti. Naplánovaná oznámení a živé aktivity mohou na displeji zobrazit předmět, čas a učebnu. Vlastní úkoly jsou v chráněném souboru bez zálohy. Po odhlášení zůstávají v telefonu dostupné pro stejného žáka.
- **Mac** má vlastní přihlášení v Klíčence. Ve složce `~/Library/Application Support/SkolaOnTime` zůstává historie otisků a počtů změn. Odpojení odstraní tokeny a příjemce. Historii můžeš po vypnutí všech klientů odstranit samostatně.
- **MCP** zpřístupní zvolená školní data klientovi, kterému ho připojíš. Pokud klient používá vzdálený model, mohou se k němu data dostat. Přístup ke zprávám zahrnuje celý školní účet. Volitelné signály pro agenty obsahují názvy oblastí, čas, typ události a náhodné ID.

Neukládej školní odpovědi ani soukromé obrázky do GitHubu. [Hlášení problémů](../SECURITY.md).

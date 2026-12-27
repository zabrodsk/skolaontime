# Na iPhone

Potřebuješ Mac s Xcode 26 nebo novějším a iPhone s iOS 18 nebo novějším. Pro simulátor stačí otevřít projekt v Xcode a spustit aplikaci. Ukázka nepoužívá síť. Nikam neposílej své přihlašovací údaje.

## Vlastní sestavení

1. Otevři `iOS/SkolaOnTime.xcodeproj`. V **Signing & Capabilities** nastav svůj tým pro aplikaci i rozšíření **NextClassWidget**.
2. Zvol své jedinečné ID aplikace a k němu stejné ID s příponou `.nextclass` pro widget. Identifikátor úlohy na pozadí musí být stejný v nastavení aplikace a v [PhoneUpdates.swift](../iOS/SkolaOnTime/PhoneUpdates.swift).
3. Vyber svůj telefon jako cíl a sestav aplikaci. Pokud vygeneruješ projekt znovu pomocí XcodeGen, místní změny v Xcode přepíšeš. Nastavení týmu neposílej do repozitáře.
4. Klepni na **Přihlásit se**. Rodič s více dětmi vybere žáka. Aktuální data načteš tažením dolů.

## Zvonek na kartě Dnes

- **Změna učebny v rozvrhu** porovnává úspěšná načtení tohoto a příštího týdne. První průchod je tichý. Chybějící místnost a nejednoznačné souběžné skupiny přeskočí. Změny sleduje i během probíhající hodiny.
- **Kontrolovat i při zamčení** umožní aplikaci načíst školní přihlášení z Klíčenky po prvním odemčení po restartu. Při zamčení čte profil a rozvrh vybraného žáka. Čas aktualizace na pozadí [určuje iOS](https://developer.apple.com/documentation/backgroundtasks/choosing-background-strategies-for-your-app).
- **Přesuny o přestávkách** jsou místní připomínky podle posledního rozvrhu. Při pauze nad půl hodiny dorazí deset minut před začátkem výuky.
- **Živá aktivita** ukazuje další předmět, místnost a odpočet. Na iOS 26 a novějším otevřením aplikace [naplánuješ nejbližší aktivitu](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities). Pro další hodinu aplikaci znovu otevři. Na starším iOS ji otevři o přestávce. Na stejný přesun aplikace neplánuje druhé upozornění.

Pro obecná oznámení otevři **Můj účet → Ostatní změny**. Kontroly na telefonu nevyžadují počítač ani MCP. Pokud nechceš zobrazovat učebnu na zamčeném telefonu, nech vypnuté živé aktivity i podrobná upozornění.

#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
entry="$PWD/Agent/dist/skolaontime.mjs"
if ! command -v node >/dev/null || [[ ! -f "$entry" ]]; then
    echo "Chybí Node.js nebo sestavení MCP. Podívej se do README.md."
    exit 1
fi
printf '\nŠkola OnTime · Neoficiální klient pro Školu Online\n'
while true; do
    printf '\n  1   Přihlásit se a vybrat agenty\n'
    printf '  2   Ověřit připojení ke škole\n'
    printf '  3   Vybrat Grok Bot a Muse\n'
    printf '  4   Spustit Škola OnTime Watch · ukončení pomocí Ctrl+C\n'
    printf '  5   Vypnout upozornění na Macu\n'
    printf '  6   Odhlásit se a odpojit agenty\n\n'
    printf '  7   Ukázkový rozvrh bez přihlášení\n'
    printf '  8   Přidat vlastní webhook\n'
    printf '  9   Ověřit spojení s agenty bez odesílání zpráv\n\n'
    read -r -p "Vyber číslo. Prázdný řádek nabídku zavře. " choice || exit 0
    case "$choice" in
        1) action=(connect) ;;
        2) action=(check) ;;
        3) action=(agents) ;;
        4) exec node "$entry" watch ;;
        5) action=(alerts-off) ;;
        6) action=(disconnect) ;;
        7) action=(today --demo) ;;
        8) action=(webhook) ;;
        9) action=(agent-check) ;;
        "") exit 0 ;;
        *) echo "Vyber číslo od 1 do 9."; continue ;;
    esac
    status=0
    node "$entry" "${action[@]}" || status=$?
    if [[ ! -t 0 ]]; then exit "$status"; fi
done

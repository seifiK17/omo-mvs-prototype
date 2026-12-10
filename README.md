# MVS prototyp – meziknihovní výpůjční služba (OMO, Úloha 6)

Jednoduchá spustitelná aplikace, která podporuje TO-BE proces vyřízení žádosti o meziknihovní výpůjční službu (MVS).
Vznikla s podporou AI podle analytického zadání z Úlohy 5 a TO-BE modelu z Úlohy 4.
Autoři: **Martin Seifert, Daniel Černík**.

Aplikace je statická (HTML + JavaScript bez serveru a bez instalace). Stav se ukládá do `localStorage` v prohlížeči.
Katalogy, partnerská knihovna, platební brána a e-mail jsou **simulované** (rozhraní IF-01 až IF-07 ze zadání).

## Spuštění

- **GitHub Pages:** v repozitáři *Settings → Pages → Deploy from a branch → `main` / `/ (root)`*. Aplikace pak běží na `https://<uživatel>.github.io/<repozitář>/`.
- **Lokálně:** otevřete soubor `index.html` v prohlížeči (nic se neinstaluje).
- **Testy:** `node --test tests/engine.test.js` (Node.js 18+, bez závislostí). Volitelný test v prohlížeči: `node tests/e2e.playwright.js` (vyžaduje Playwright).

## Jak projít základní scénář (happy path)

1. Přihlášený uživatel **Čtenář: Jana Nováková** → záložka *Nová žádost* → tlačítko ukázkových dat „Algoritmy a datové struktury“ → *Zaplatit a odeslat žádost*.
2. Záložka *Okolní svět (simulace)* → u objednávky *Potvrdit* (partnerská knihovna potvrdí).
3. Uživatel **Podatelna** → *Příjem zásilky* → kliknout na kód průvodky → *Potvrdit převzetí* (výpůjčka se založí a čtenář dostane avízo).
4. Uživatel **Pult** → *Vydání knihy* → kliknout na exemplář → *Ověřit a vydat*.
5. Zpět jako čtenář → *Moje žádosti*: stav **Vydána**.

Výjimky: čtenář **Karel Dlužný** (dluh 150 Kč) → automatické zamítnutí s vrácením poplatku; **Eva Středová** (dluh 60 Kč) → ruční posouzení koordinátorem;
tlačítka **+1 den / +7 dní / +30 dní** posouvají simulovaný čas (SLA storno po 2 pracovních dnech, zpoždění zásilky po 10, připomenutí po 7 a storno po 30 dnech);
v záložce *Okolní svět* lze zapnout výpadek katalogů, partnera nebo platební brány (3 opakování po 5 minutách, potom úkol pro koordinátora).

## Pokrytí zadání (Úloha 5)

| Případ užití | Role / záložka | Prvky TO-BE |
|---|---|---|
| UC-01 Podat žádost | Čtenář / Nová žádost | start, Vyhodnotit žádost, Odeslat zamítnutí |
| UC-02 Posoudit žádost ručně | Koordinátor / Úkoly | Posoudit žádost ručně |
| UC-03 Přijmout zásilku | Podatelna / Příjem zásilky | Naskenovat průvodku, Založit výpůjčku, Odeslat avízo |
| UC-04 Vydat knihu | Pult / Vydání knihy | Ověřit totožnost, Naskenovat knihu a zapsat výpůjčku |
| UC-05 Vyřešit zpoždění | Koordinátor / Úkoly | Vyřešit zpoždění zásilky |
| UC-06 Stornovat nevyzvednutou | Pult / Úkoly pultu | Stornovat nevyzvednutou výpůjčku |

Co prototyp nepokrývá, je popsáno v protokolu ověření (`docs/protokol-overeni.pdf`).

## Struktura

- `index.html`, `src/style.css`, `src/app.js` – uživatelské rozhraní
- `src/engine.js` – logika procesu (bez DOM, testovatelná v Node), simulované adaptéry rozhraní
- `tests/engine.test.js` – 25 automatických testů akceptačních kritérií; `tests/e2e.playwright.js` – test v prohlížeči
- `docs/` – protokol ověření a snímek obrazovky

## Poznámka o AI

Kód, testy i dokumentaci vytvořila AI (Claude) podle zadání týmu. Ověření, opravy a zjištěné nesoulady jsou v protokolu. Demo data (knihy, knihovny, čtenáři) jsou vymyšlená.

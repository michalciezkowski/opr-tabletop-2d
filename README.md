# OPR Tabletop 2D — Co-Op vs AI

Lekka, przeglądarkowa gra bitewna z widokiem z góry (2D top-down) do grania w One Page Rules (Skirmish `48"×48"` oraz Pełna Skala `72"×48"`) przeciwko autonomicznemu AI.

## Główne funkcje
- **Import rozpisek ArmyForge** (Gracz + AI) dla `GFF`, `AOFS`, `GF`, `AOF` + gotowe rozpiski demo.
- **Edytor i generator stołu z 4 typami terenów OPR:** `Blocking` (blokuje LOS i ruch), `Cover` (+1 Defense), `Difficult` (ruch maks. 6"), `Dangerous` (test na 1).
- **Ruch w formacji („klejenie” modeli) lub pojedynczo (`Shift`)** z pomiarem przebytego dystansu, okręgami zasięgu i wykrywaniem złamanej kohezji (`>1"`).
- **Raycasting LOS & Osłony + Miarka calowa** (`Clear` / `Cover +1` / `Blocked`).
- **Tryb hybrydowy rzutów kośćmi:** automatyczny symulator w apce lub ręczne wpisywanie wyników z fizycznych kości.
- **Autonomiczne AI 2D** z omijaniem przeszkód `Blocking` (A*) i przejmowaniem znaczników.

## Uruchomienie i testy (Node.js v26)
```powershell
node --test tests/*.test.ts
node scripts/build.ts
```
Gotowy, samodzielny plik `index.html` działa bez serwera i na GitHub Pages.

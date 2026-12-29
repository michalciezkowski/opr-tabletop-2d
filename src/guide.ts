export interface GuideTab {
  id: string;
  label: string;
  html: string;
}

export interface TourStep {
  id: string;
  title: string;
  body: string;
  selector: string;
  fallbackSelector?: string;
}

export const GUIDE_TABS: GuideTab[] = [
  {
    id: 'controls',
    label: '🎮 Sterowanie i skróty',
    html: `
      <div class="guide-section">
        <h4>Ruch oddziałów i kamera</h4>
        <ul>
          <li><strong>LPM (przeciągnij model):</strong> przesuwa <strong>cały oddział</strong> z automatycznym klejeniem formacji i omijaniem budynków.</li>
          <li><strong>Shift + LPM</strong> (lub tryb <em>👤 Pojedynczy model</em>): przesuwa <strong>1 podstawkę</strong> — zachowaj kohezję <code>1"</code> między sąsiednimi modelami.</li>
          <li><strong>Kółko myszy:</strong> przybliżenie / oddalenie stołu.</li>
          <li><strong>PPM lub środkowy przycisk myszy:</strong> przesuwanie widoku kamery (pan).</li>
          <li><strong>Klik na jednostkę na liście po prawej:</strong> natychmiast centruje kamerę na oddziale i pokazuje jego statystyki (również jednostek AI).</li>
        </ul>
      </div>
      <div class="guide-section">
        <h4>Narzędzia pomocnicze</h4>
        <ul>
          <li><strong>📏 Miarka &amp; LOS:</strong> kliknij i przeciągnij na mapie, żeby sprawdzić dokładną odległość w calach oraz status linii wzroku (<code>CLEAR</code> / <code>COVER</code> / <code>BLOCKED</code>).</li>
          <li><strong>⭕ Zasięgi:</strong> pokazuje okręgi ruchu <code>Advance</code>, <code>Rush/Charge</code> oraz zasięg wybranej broni.</li>
          <li><strong>↩️ Cofnij:</strong> cofa ostatni ruch, atak lub aktywację AI (historia do 25 kroków).</li>
          <li><strong>Zapis gry:</strong> stan bitwy zapisuje się automatycznie w przeglądarce po każdej akcji.</li>
        </ul>
      </div>
    `,
  },
  {
    id: 'rules',
    label: '⚔️ Tura i zasady OPR v3.6',
    html: `
      <div class="guide-section">
        <h4>1. Rozstawienie i Inicjatywa</h4>
        <ul>
          <li>Przed Rundą 1 przestawiasz oddziały w swojej strefie rozstawienia (jednostki ze <code>Scout</code>/<code>Vanguard</code> mogą wyjść <code>+9"</code> dalej, a <code>Ambush</code>/<code>Infiltrate</code> w dowolnym miejscu).</li>
          <li>Kliknij <strong>🎲 Rzut o inicjatywę</strong> — losuje pierwszego gracza w Rundzie 1. W Rundach 2–4 zaczyna strona, która pierwsza skończyła aktywacje w poprzedniej rundzie.</li>
        </ul>
      </div>
      <div class="guide-section">
        <h4>2. Naprzemienne aktywacje i akcje</h4>
        <ul>
          <li>Gracz i AI aktywują jednostki <strong>na zmianę</strong> po jednej, dopóki wszyscy nie wykonają ruchu.</li>
          <li><strong>Hold (0") / Advance (6" lub 8" Fast):</strong> ruch + możliwość strzelania ze wszystkich broni dystansowych.</li>
          <li><strong>Rush (12" / 16"):</strong> szybki bieg — <strong>bez strzelania</strong> (chyba że broń ma <code>Assault</code> w zwarciu).</li>
          <li><strong>Charge (12" / 16"):</strong> wejście w kontakt <code>≤ 3"</code> i atak bronią do walki wręcz (oraz opcjonalnie bronią <code>Assault</code>).</li>
        </ul>
      </div>
      <div class="guide-section">
        <h4>3. Walka wręcz, Morale i Zwycięstwo</h4>
        <ul>
          <li>Po zakończeniu aktywacji w szarży obrońca wykonuje <strong>Kontratak</strong>, przegrany rzuca <strong>Test Morale</strong>, atakujący odsuwa się o <code>1"</code>, a obie strony dostają <strong>Fatigued</strong> (kolejne ciosy wręcz do końca rundy tylko na <code>6+</code>).</li>
          <li><strong>Shaken:</strong> oblany test morale — w następnej aktywacji jednostka może tylko <em>Odpocząć i zdjąć Shaken</em>. W walce wręcz przy <code>≤ 50%</code> stanu oblany test to <strong>Routed</strong> (ucieczka ze stołu).</li>
          <li><strong>Znaczniki (4 rundy):</strong> na koniec rundy oddział w promieniu <code>3"</code> (bez wrogów w <code>3"</code>) przejmuje znacznik. Wygrywa strona z większą liczbą znaczników / VP.</li>
        </ul>
      </div>
    `,
  },
  {
    id: 'terrain',
    label: '🧱 Tereny, LOS i Cover',
    html: `
      <div class="guide-section">
        <h4>Klasy terenów OPR v3.6</h4>
        <ul>
          <li>🧱 <strong>Sight Blocking + Impassable</strong> (budynki, mury, skały): blokują linię wzroku i ruch (<code>Flying</code> może przelatywać nad nimi, ale nie kończyć ruchu w środku).</li>
          <li>🛡️ <strong>Cover</strong> (ruiny, barykady, lasy): daje <code>+1</code> do Obrony przeciw ostrzałowi.</li>
          <li>🪖 <strong>Okopy (Cover w środku):</strong> dają <code>+1</code> Obrony <em>tylko</em> modelom stojącym wewnątrz okopu (nie chronią modeli stojących za okopem).</li>
          <li>🌫️ <strong>Dense + Difficult</strong> (gęsty las / dżungla): ogranicza ruch do maks. <code>6"</code>, pozwala strzelać <em>do środka</em> i <em>ze środka</em> (z Cover), ale blokuje strzały <em>na wylot</em>.</li>
          <li>☢️ <strong>Dangerous / 🏚️ Unstable:</strong> wejście w teren (lub ruch <code>&gt; 6"</code> w Unstable) automatycznie uruchamia test — po 1 kości na każdą pozostałą ranę, każda <code>1</code> to rana.</li>
        </ul>
      </div>
      <div class="guide-section">
        <h4>🟡 Strefy VP (Znaczniki Celów)</h4>
        <ul>
          <li><strong>Co to jest:</strong> numerowane punkty na mapie z przerywanym okręgiem o promieniu <code>3"</code>. Kolor pokazuje właściciela: <strong>żółty</strong> = neutralny, <strong>niebieski</strong> = Gracz, <strong>czerwony</strong> = AI.</li>
          <li><strong>Jak przejąć i zdobywać VP:</strong> na koniec każdej rundy (1–4) jednostka stojąca w <code>3"</code> od znacznika (bez wrogów w <code>3"</code>) przejmuje go. Za każdy kontrolowany znacznik na koniec rundy dostajesz <strong>+1 VP (Victory Point)</strong> — licznik widać w górnym pasku.</li>
          <li><strong>Utrzymanie i spór:</strong> przejęty znacznik zostaje Twój nawet po odejściu, ale jeśli w <code>3"</code> wejdzie wróg (obie strony naraz), znacznik wraca do stanu neutralnego.</li>
        </ul>
      </div>
      <div class="guide-section">
        <h4>Jak działa LOS i częściowa zasłona</h4>
        <ul>
          <li><strong>Pojedynczy model:</strong> jeśli strzelec widzi mniej niż <code>50%</code> podstawki celu zza rogu ściany — cel otrzymuje <strong>Cover (+1 Def)</strong>.</li>
          <li><strong>Oddział wielomodelowy:</strong> jeśli większość (<code>&gt; 50%</code>) żywych modeli celu stoi w terenie Cover albo jest zasłonięta za ścianą — cały oddział otrzymuje <strong>Cover (+1 Def)</strong>.</li>
          <li><strong>Blast(X)</strong> i <strong>Ignores Cover</strong> ignorują bonus z osłony.</li>
        </ul>
      </div>
    `,
  },
  {
    id: 'transport',
    label: '🚌 Transport, AI i kości',
    html: `
      <div class="guide-section">
        <h4>Transport(X)</h4>
        <ul>
          <li>Pojazd z <code>Transport(X)</code> mieści modele: zwykły model = <code>1</code> miejsce, model z <code>Tough(X)</code> = <code>X</code> miejsc, ale <strong>Hero</strong> zawsze zajmuje <code>1</code> miejsce.</li>
          <li>W fazie <strong>Rozstawienia</strong> możesz załadować piechotę przed Rundą 1. Podczas bitwy jednostka w promieniu <code>3"</code> może wsiąść, a pasażerowie mogą wysiąść w promieniu <code>6"</code> od pojazdu.</li>
          <li>Zniszczony transport automatycznie ewakuuje pasażerów w <code>6"</code> z testem Dangerous i statusem <code>Shaken</code>.</li>
        </ul>
      </div>
      <div class="guide-section">
        <h4>AI i tryby rzutów kośćmi</h4>
        <ul>
          <li><strong>🤖 Taktyka AI:</strong> oddziały AI rozdzielają się na wolne znaczniki (z priorytetem swojej strefy), podchodzą (<code>Advance</code>), by zmaksymalizować zasięg krótszych broni, oraz szarżują (w tym z bronią <code>Assault</code>), gdy walka wręcz zadaje więcej obrażeń.</li>
          <li><strong>🎲 Rzuty: Auto</strong> — aplikacja sama rzuca D6, liczy AP, Cover, Regen, <code>Devout</code>/<code>Ferocious</code>, <code>Piercing Charge</code>, <code>Limited</code> i zapisuje wyniki w Dzienniku.</li>
          <li><strong>✋ Ręczne kości</strong> — aplikacja wylicza wszystkie modyfikatory (ile kości, na ile trafienie/obrona), a Ty rzucasz prawdziwymi kostkami przy stole i wpisujesz wynik.</li>
        </ul>
      </div>
    `,
  },
];

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'canvas',
    title: '1/5 • Przesuń swoją pierwszą jednostkę',
    body: 'Kamera jest już ustawiona na Twoim pierwszym oddziale. Złap niebieski model lewym przyciskiem myszy i przesuń go po stole: zielony okrąg to Advance (możesz po nim strzelać), pomarańczowy to Rush/Charge. Przytrzymaj Shift, by przesunąć 1 model. Gdy ustawisz oddział, kliknij Dalej.',
    selector: '#tabletop-canvas',
  },
  {
    id: 'active-card',
    title: '2/5 • Wybierz cel i zaatakuj',
    body: 'Kliknij czerwoną jednostkę AI na mapie (albo ikonę 🎯 na liście), aby wyznaczyć cel — zobaczysz linię LOS (CLEAR / COVER / BLOCKED). W tym panelu wybierz broń i kliknij 🎲 Atakuj (lub 🔥 Użyj wszystkich broni), a po wszystkim ✓ Zakończ aktywację.',
    selector: '#tour-active-card',
    fallbackSelector: '.sidebar',
  },
  {
    id: 'ai-log',
    title: '3/5 • Naprzemienna tura AI',
    body: 'Aktywacje są naprzemienne: po zakończeniu ruchu swojej jednostki kliknij 🤖 Wykonaj Ruch AI. Przeciwnik sam wybierze najlepszy znacznik, cel i broń, a szczegółowe rzuty kośćmi pojawią się w Dzienniku Bitwy na dole.',
    selector: '#tour-ai-panel',
    fallbackSelector: '#tour-log-panel',
  },
  {
    id: 'roster',
    title: '4/5 • Lista armii i szybki focus kamery',
    body: 'Kliknięcie dowolnego oddziału na liście (Twojego lub AI) natychmiast centruje na nim kamerę i wyświetla jego bronie oraz zasady specjalne — wygodne przy większych armiach.',
    selector: '#tour-units-panel',
    fallbackSelector: '.sidebar',
  },
  {
    id: 'scoreboard',
    title: '5/5 • Znaczniki, wynik VP, kości i Cofnij',
    body: 'Na koniec każdej z 4 rund przejmujesz znaczniki w promieniu 3". W górnym pasku śledzisz wynik VP, przełączasz Auto / Ręczne kości, Miarkę 📏, ściągawkę ❓ Jak grać oraz ↩️ Cofnij. Powodzenia!',
    selector: '#tour-scoreboard',
    fallbackSelector: '.topbar',
  },
];

export function renderGuideModalHtml(activeTabId: string): string {
  const activeTab = GUIDE_TABS.find((t) => t.id === activeTabId) ?? GUIDE_TABS[0];
  return `
    <div class="guide-backdrop" data-action="close-guide">
      <div class="guide-modal" data-action="noop">
        <div class="guide-header">
          <div>
            <h2>❓ Jak grać — OPR Tabletop 2D</h2>
            <div class="muted">Skrót sterowania aplikacją i zasad One Page Rules v3.6</div>
          </div>
          <div class="row">
            <button class="btn btn-primary btn-sm" data-action="start-tour">🎓 Szybki tour (5 kroków)</button>
            <button class="btn btn-sm" data-action="close-guide" title="Zamknij (Esc)">✕</button>
          </div>
        </div>
        <div class="guide-tabs">
          ${GUIDE_TABS.map(
            (tab) => `
              <button
                class="btn btn-sm ${tab.id === activeTab.id ? 'btn-active' : ''}"
                data-action="set-guide-tab"
                data-tab-id="${tab.id}"
              >${tab.label}</button>
            `,
          ).join('')}
        </div>
        <div class="guide-body">
          ${activeTab.html}
        </div>
        <div class="guide-footer">
          <span class="muted">Wskazówka: możesz otworzyć tę ściągawkę w dowolnym momencie w trakcie bitwy.</span>
          <div class="row">
            <button class="btn btn-primary" data-action="start-tour">🎓 Uruchom szybki tour (5 kroków)</button>
            <button class="btn" data-action="close-guide">Zamknij</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderTourOverlayHtml(stepIndex: number): string {
  const step = TOUR_STEPS[stepIndex];
  if (!step) return '';
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;
  return `
    <div class="tour-layer" id="tour-layer">
      <div class="tour-spotlight" id="tour-spotlight"></div>
      <div class="tour-card" id="tour-card">
        <div class="row-between" style="margin-bottom:6px;">
          <strong style="color:#38bdf8;font-size:14px;">${step.title}</strong>
          <button class="btn btn-sm" data-action="tour-close" title="Zakończ tour (Esc)">✕</button>
        </div>
        <p style="margin:0 0 12px;font-size:12.5px;line-height:1.5;color:#e2e8f0;">${step.body}</p>
        <div class="row-between">
          <button class="btn btn-sm" data-action="tour-close">Pomiń</button>
          <div class="row">
            ${!isFirst ? `<button class="btn btn-sm" data-action="tour-prev">← Wstecz</button>` : ''}
            ${
              isLast
                ? `<button class="btn btn-sm btn-success" data-action="tour-close">✅ Zakończ i graj</button>`
                : `<button class="btn btn-sm btn-primary" data-action="tour-next">Dalej →</button>`
            }
          </div>
        </div>
      </div>
    </div>
  `;
}

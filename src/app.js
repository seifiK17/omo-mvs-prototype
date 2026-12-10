/* Uživatelské rozhraní prototypu MVS (UC-01 až UC-06). Veškerá logika je v engine.js. */
(function () {
  'use strict';
  const M = window.MVS, KEY = 'mvs-prototype-state-v1';
  let E;
  try { const raw = localStorage.getItem(KEY); E = M.createEngine(raw ? JSON.parse(raw) : undefined); } catch (e) { E = M.createEngine(); }
  const S = () => E.state();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S())); } catch (e) { /* bez úložiště */ } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (ms) => { if (!ms) return '–'; const d = new Date(ms); const p = (n) => String(n).padStart(2, '0'); return p(d.getUTCDate()) + '. ' + p(d.getUTCMonth() + 1) + '. ' + d.getUTCFullYear() + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };
  const $ = (id) => document.getElementById(id);
  const val = (id) => { const el = $(id); return el ? el.value : ''; };

  const TABS = {
    'Čtenář': [['nova', 'Nová žádost'], ['moje', 'Moje žádosti']],
    'Koordinátor': [['ukoly-k', 'Úkoly'], ['vse', 'Všechny žádosti'], ['nast', 'Nastavení a metriky']],
    'Podatelna': [['prijem', 'Příjem zásilky']],
    'Pult': [['vydani', 'Vydání knihy'], ['ukoly-p', 'Úkoly pultu']]
  };
  const COMMON = [['svet', 'Okolní svět (simulace)'], ['log', 'Zprávy a audit']];
  let userId = (localStorage.getItem(KEY + '-user')) || 'R-1', tab = null, last = null, formState = {}, errors = {};

  function users() { const s = S(); return [...s.readers.map((r) => ({ id: r.id, role: 'Čtenář', label: 'Čtenář: ' + r.jmeno + ' ' + r.prijmeni + ' (průkaz ' + r.cisloPrukazu + ', dluh ' + r.dluhKc + ' Kč)' })), ...s.users.map((u) => ({ id: u.id, role: u.role, label: u.role + ': ' + u.jmeno }))]; }
  const cur = () => { const u = users().find((x) => x.id === userId) || users()[0]; return { id: u.id, role: u.role }; };
  const msg = (text, ok) => { last = { text, ok }; $('msg').innerHTML = '<div class="' + (ok ? 'ok' : 'err') + '">' + esc(text) + '</div>'; };
  const done = (r, okText) => { if (r && r.ok === false) { msg(r.error || 'Akce se nezdařila.', false); } else { msg((r && r.message) || okText || 'Hotovo.', true); } save(); render(); };

  function reqLabel(id) { const r = S().requests.find((x) => x.id === id); return r ? r.cislo + ' – ' + r.nazev : id; }
  function readerOf(req) { return S().readers.find((r) => r.id === req.ctenarId); }

  // ----- obrazovky -----
  const V = {
    nova() {
      const f = formState, er = errors, s = S();
      const demo = [['Algoritmy a datové struktury', 'Eva Procházková', M.ISBN.algo, '', '2020', '3 držitelé'], ['Teorie procesního řízení', 'Karel Dvořák', M.ISBN.proc, '', '2018', '1 držitel'], ['Úvod do knihovnictví', 'Jan Starý', M.ISBN.fond, '', '2015', 'je ve fondu'], ['Vzácný svazek', 'Neznámý', '9788020000057', '', '1999', 'žádný držitel'], ['Časopis Čtenář', '', '', M.ISSN_CAS, '2024', 'časopis']];
      const fe = (k) => er[k] ? '<div class="field-err">' + esc(er[k]) + '</div>' : '';
      return '<div class="grid"><div class="card"><h2>Nová žádost o MVS (UC-01)</h2><div class="hint">Ukázková data: ' + demo.map((d, i) => '<button class="sec small" data-act="demo" data-i="' + i + '">' + esc(d[0]) + ' (' + d[5] + ')</button>').join(' ') + '</div>' +
        '<label for="f-nazev">Název *</label><input id="f-nazev" value="' + esc(f.nazev) + '">' + fe('nazev') +
        '<label for="f-autor">Autor</label><input id="f-autor" value="' + esc(f.autor) + '">' + fe('autor') +
        '<label for="f-isbn">ISBN</label><input id="f-isbn" value="' + esc(f.isbn) + '">' + fe('isbn') +
        '<label for="f-issn">ISSN</label><input id="f-issn" value="' + esc(f.issn) + '">' + fe('issn') +
        '<label for="f-rok">Rok vydání</label><input id="f-rok" value="' + esc(f.rok) + '">' + fe('rok') +
        '<div class="hint">Poplatek ' + s.settings.poplatek + ' Kč se platí předem přes platební bránu (simulace). Žádost vznikne až po potvrzení platby.</div>' +
        '<div class="inl"><label><input type="radio" name="pay" value="ok" checked> simulace: platba proběhne</label><label><input type="radio" name="pay" value="fail"> simulace: platba selže</label></div>' + fe('platba') + fe('prukaz') +
        '<button class="primary" data-act="submit">Zaplatit a odeslat žádost</button></div></div>';
    },
    moje() {
      const me = cur(), rs = E.listRequests(me);
      const ns = S().notifications.filter((n) => n.komu === 'čtenář' && rs.some((r) => r.id === n.zadostId));
      return '<div class="card"><h2>Moje žádosti (FR-40)</h2>' + (rs.length ? '<table><tr><th>Číslo</th><th>Dokument</th><th>Stav</th><th>Vyhodnocení</th><th>Historie stavů</th></tr>' + rs.map((r) => '<tr><td>' + esc(r.cislo) + '</td><td>' + esc(r.nazev) + '<div class="muted">' + esc(r.autor) + '</div></td><td><span class="tag">' + esc(r.stav) + '</span></td><td>' + esc(r.vysledekTriaze || '–') + (r.duvodZamitnuti ? '<div class="muted">' + esc(r.duvodZamitnuti) + '</div>' : '') + '</td><td class="small">' + r.stavy.map((x) => esc(x.stav) + ' (' + fmt(x.cas) + ')').join('<br>') + '</td></tr>').join('') + '</table>' : '<p class="muted">Zatím nemáte žádnou žádost.</p>') + '</div>' +
        '<div class="card"><h2>Zprávy pro mě</h2>' + (ns.length ? '<table><tr><th>Kdy</th><th>Typ</th><th>Text</th></tr>' + ns.slice().reverse().map((n) => '<tr><td>' + fmt(n.odeslano) + '</td><td>' + esc(n.typ) + '</td><td>' + esc(n.text) + '</td></tr>').join('') + '</table>' : '<p class="muted">Žádné zprávy.</p>') + '</div>';
    },
    'ukoly-k'() { return taskCards('Koordinátor'); },
    'ukoly-p'() { return taskCards('Pult'); },
    vse() {
      const rs = E.listRequests(cur());
      return '<div class="card"><h2>Všechny žádosti</h2><table><tr><th>Číslo</th><th>Čtenář</th><th>Dokument</th><th>Stav</th><th>Vyhodnocení</th><th>Vytvořeno</th></tr>' + rs.slice().reverse().map((r) => { const rd = readerOf(r); return '<tr><td>' + esc(r.cislo) + '</td><td>' + esc(rd.jmeno + ' ' + rd.prijmeni) + '</td><td>' + esc(r.nazev) + '</td><td><span class="tag">' + esc(r.stav) + '</span></td><td>' + esc(r.vysledekTriaze || '–') + '</td><td>' + fmt(r.vytvoreno) + '</td></tr>'; }).join('') + '</table></div>';
    },
    nast() {
      const s = S(), m = E.metrics(), lab = { prahAutoSchvaleni: 'Práh automatického schválení – dluh do (Kč)', prahZamitnuti: 'Práh zamítnutí – dluh nad (Kč)', slaPotvrzeni: 'Lhůta pro potvrzení objednávky (pracovní dny)', slaDoruceni: 'Lhůta pro doručení zásilky (pracovní dny)', pripomenuti: 'Připomenutí vyzvednutí po (kalendářních dnech)', storno: 'Storno nevyzvednuté po (kalendářních dnech)', poplatek: 'Poplatek za MVS (Kč)', lhutaVypujcky: 'Délka výpůjčky (dny)' };
      const v = (x) => x === null ? '–' : x;
      return '<div class="grid"><div class="card"><h2>Nastavení pravidel (FR-39)</h2>' + Object.keys(lab).map((k) => '<label for="s-' + k + '">' + lab[k] + '</label><input id="s-' + k + '" type="number" min="0" value="' + s.settings[k] + '">').join('') + '<button class="primary" data-act="saveSettings">Uložit nastavení</button></div>' +
        '<div class="card"><h2>Metriky procesu (FR-38)</h2><table><tr><td>Žádostí celkem</td><td>' + m.zadostiCelkem + '</td></tr><tr><td>Uzavřených vydáním</td><td>' + m.uzavrenych + '</td></tr><tr><td>Průměrná průběžná doba (dny)</td><td>' + v(m.prumernaDoba) + '</td></tr><tr><td>Podíl ručních urgencí (úkol zpoždění zásilky)</td><td>' + v(m.podilUrgenci) + (m.podilUrgenci === null ? '' : ' %') + '</td></tr><tr><td>Objednávky potvrzené partnerem v SLA</td><td>' + v(m.podilPotvrzenychDo2Dnu) + (m.podilPotvrzenychDo2Dnu === null ? '' : ' %') + '</td></tr><tr><td>Podíl nevyzvednutých</td><td>' + v(m.podilNevyzvednutych) + (m.podilNevyzvednutych === null ? '' : ' %') + '</td></tr></table></div></div>';
    },
    prijem() {
      const s = S(), exp = s.orders.filter((o) => o.stav === 'Potvrzena');
      return '<div class="grid"><div class="card"><h2>Příjem zásilky (UC-03)</h2><label for="p-code">Kód průvodky (nebo číslo žádosti)</label><input id="p-code" placeholder="např. PRV-1">' +
        '<label for="p-obal">Stav obalu</label><select id="p-obal"><option>V pořádku</option><option>Poškozená</option></select><label for="p-note">Poznámka (u poškozené povinná)</label><textarea id="p-note" rows="2"></textarea>' +
        '<button class="primary" data-act="receive">Potvrdit převzetí</button></div>' +
        '<div class="card"><h2>Očekávané zásilky</h2>' + (exp.length ? '<table><tr><th>Kód průvodky</th><th>Žádost</th><th>Držitel</th><th>Očekáváno do</th></tr>' + exp.map((o) => '<tr><td><button class="sec small" data-act="fillcode" data-code="' + esc(o.kodPruvodky) + '">' + esc(o.kodPruvodky) + '</button></td><td>' + esc(reqLabel(o.zadostId)) + '</td><td>' + esc(s.holders.find((h) => h.id === o.drzitelId).nazev) + '</td><td>' + fmt(o.ocekavaneDoruceni) + '</td></tr>').join('') + '</table><p class="muted">Kliknutím na kód ho vložíte (simulace čtečky čárových kódů).</p>' : '<p class="muted">Žádné očekávané zásilky.</p>') + '</div></div>';
    },
    vydani() {
      const s = S(), ready = s.loans.filter((l) => l.stav === 'Připravena');
      return '<div class="grid"><div class="card"><h2>Připravené výpůjčky</h2>' + (ready.length ? '<table><tr><th>Exemplář</th><th>Čtenář</th><th>Podmínky</th><th>Vyzvednout do</th><th>Regál</th></tr>' + ready.map((l) => { const rd = s.readers.find((r) => r.id === l.ctenarId); return '<tr><td><button class="sec small" data-act="fillbook" data-code="' + l.kodExemplare + '" data-card="' + rd.cisloPrukazu + '">' + l.kodExemplare + '</button></td><td>' + esc(rd.jmeno + ' ' + rd.prijmeni) + ' (' + rd.cisloPrukazu + ')</td><td>' + esc(l.podminky) + '</td><td>' + fmt(l.lhutaVyzvednuti) + '</td><td><input id="sh-' + l.id + '" value="' + esc(l.umisteniRegal) + '" style="width:80px"> <button class="sec small" data-act="shelve" data-id="' + l.id + '">Uložit</button></td></tr>'; }).join('') + '</table><p class="muted">Kliknutím na exemplář vyplníte formulář vydání (simulace čtečky).</p>' : '<p class="muted">Žádné připravené výpůjčky.</p>') + '</div>' +
        '<div class="card"><h2>Vydání knihy (UC-04)</h2><label for="v-card">Číslo čtenářského průkazu (čtečka)</label><input id="v-card"><label for="v-book">Kód knihy (čtečka)</label><input id="v-book">' +
        '<div class="inl" style="margin-top:6px"><label><input type="checkbox" id="v-manual"> čtečka nefunguje – ruční zadání průkazu</label></div><label for="v-appr">Potvrzení koordinátora (jen při ručním zadání)</label><select id="v-appr"><option value="">– žádné –</option>' + s.users.filter((u) => u.role === 'Koordinátor').map((u) => '<option value="' + u.id + '">' + esc(u.jmeno) + '</option>').join('') + '</select>' +
        '<button class="primary" data-act="issue">Ověřit a vydat</button>' + (formState.receipt ? '<div class="hint">' + esc(formState.receipt) + '</div>' : '') + '</div></div>';
    },
    svet() {
      const s = S(), sent = s.orders.filter((o) => o.stav === 'Odeslána');
      return '<div class="grid"><div class="card"><h2>Partnerská knihovna (IF-04, simulace)</h2>' + (sent.length ? '<table><tr><th>Objednávka</th><th>Žádost</th><th>Držitel</th><th>Odesláno</th><th>Odpověď</th></tr>' + sent.map((o) => '<tr><td>' + o.id + '</td><td>' + esc(reqLabel(o.zadostId)) + '</td><td>' + esc(s.holders.find((h) => h.id === o.drzitelId).nazev) + '</td><td>' + fmt(o.odeslano) + '<div class="muted">potvrdit do ' + fmt(o.deadlinePotvrzeni) + '</div></td><td><select id="pc-' + o.id + '"><option>Prezenčně</option><option>Absenčně</option></select><button class="sec small" data-act="pconf" data-id="' + o.id + '">Potvrdit</button> <button class="sec small" data-act="prej" data-id="' + o.id + '">Odmítnout</button></td></tr>').join('') + '</table>' : '<p class="muted">Partner nemá žádnou čekající objednávku.</p>') + '</div>' +
        '<div class="card"><h2>Simulace výpadků rozhraní (NFR-07)</h2><div class="inl"><label><input type="checkbox" data-sim="catalogDown" ' + (s.sim.catalogDown ? 'checked' : '') + '> katalogy nedostupné (IF-01..03)</label><label><input type="checkbox" data-sim="partnerDown" ' + (s.sim.partnerDown ? 'checked' : '') + '> partner nedostupný (IF-04)</label><label><input type="checkbox" data-sim="paymentDown" ' + (s.sim.paymentDown ? 'checked' : '') + '> platební brána nedostupná (IF-06)</label></div>' +
        '<h3>Čekající opakování kroků</h3>' + (s.pending.length ? '<table><tr><th>Krok</th><th>Žádost</th><th>Pokusy</th><th>Další pokus</th><th>Chyba</th></tr>' + s.pending.map((p) => '<tr><td>' + p.step + '</td><td>' + esc(reqLabel(p.rid)) + '</td><td>' + p.retries + '/3</td><td>' + fmt(p.nextAt) + '</td><td>' + esc(p.chyba) + '</td></tr>').join('') + '</table>' : '<p class="muted">Žádná.</p>') + '</div></div>';
    },
    log() {
      const s = S();
      return '<div class="card"><h2>Odeslané zprávy</h2><table><tr><th>Kdy</th><th>Komu</th><th>Typ</th><th>Text</th></tr>' + s.notifications.slice(-40).reverse().map((n) => '<tr><td>' + fmt(n.odeslano) + '</td><td>' + esc(n.komu) + '</td><td>' + esc(n.typ) + '</td><td>' + esc(n.text) + '</td></tr>').join('') + '</table></div>' +
        '<div class="card"><h2>Auditní stopa (NFR-04)</h2><table><tr><th>Kdy</th><th>Kdo</th><th>Entita</th><th>Akce</th><th>Z → na</th></tr>' + s.audit.slice(-60).reverse().map((a) => '<tr><td>' + fmt(a.cas) + '</td><td>' + esc(a.uzivatel) + '</td><td>' + esc(a.entita + ' ' + a.entitaId) + '</td><td>' + esc(a.akce) + '</td><td>' + esc((a.puvodni == null ? '' : a.puvodni) + (a.nova == null ? '' : ' → ' + a.nova)) + '</td></tr>').join('') + '</table></div>';
    }
  };

  function taskCards(role) {
    const s = S(), ts = s.tasks.filter((t) => t.role === role), open = ts.filter((t) => t.stav === 'Otevřen'), closed = ts.filter((t) => t.stav !== 'Otevřen');
    const card = (t) => {
      const req = s.requests.find((r) => r.id === t.zadostId); const rd = req && readerOf(req);
      let body = '';
      if (t.typ === 'Posoudit žádost') body = '<div class="small">Čtenář: ' + esc(rd.jmeno + ' ' + rd.prijmeni) + ', dluh ' + rd.dluhKc + ' Kč. Důvod zařazení: ' + esc(t.poznamka) + '</div><button class="sec" data-act="approve" data-id="' + t.id + '">Schválit</button><label for="r-' + t.id + '">Důvod zamítnutí (min. 10 znaků)</label><input id="r-' + t.id + '"><button class="danger" data-act="reject" data-id="' + t.id + '">Zamítnout</button>';
      else if (t.typ === 'Vyřešit zpoždění zásilky') body = '<div class="small">' + esc(t.poznamka) + '</div><label for="d-' + t.id + '">Výsledek řešení (komu jste volali, co slíbili)</label><textarea id="d-' + t.id + '" rows="2"></textarea><label for="nd-' + t.id + '">Nový očekávaný termín doručení (volitelné)</label><input type="date" id="nd-' + t.id + '"><button class="sec" data-act="wait" data-id="' + t.id + '">Uložit a čekat dál (nová lhůta)</button> <button class="danger" data-act="storno-obj" data-id="' + t.id + '">Stornovat a objednat u dalšího držitele</button>';
      else if (t.typ === 'Stornovat nevyzvednutou výpůjčku') body = '<div class="small">' + esc(t.poznamka) + (t.krok ? ' – ' + esc(t.krok) : '') + '</div><button class="sec" data-act="st-cancel" data-id="' + t.id + '">1) Potvrdit storno</button> <button class="sec" data-act="st-return" data-id="' + t.id + '">2) Připravit k vrácení</button> <button class="danger" data-act="st-missing" data-id="' + t.id + '">Kniha v regálu chybí</button>';
      else body = '<div class="small">' + esc(t.poznamka) + '</div><button class="sec" data-act="ack" data-id="' + t.id + '">Vzít na vědomí</button>';
      return '<div class="card"><b>' + esc(t.typ) + '</b> <span class="muted">' + (req ? esc(req.cislo + ' – ' + req.nazev) : '') + ' · vytvořeno ' + fmt(t.vytvoreno) + '</span>' + body + '</div>';
    };
    return '<h2>' + (role === 'Koordinátor' ? 'Úkoly koordinátora (UC-02, UC-05)' : 'Úkoly pultu (UC-06)') + '</h2>' + (open.length ? open.map(card).join('') : '<p class="muted card">Žádné otevřené úkoly.</p>') + (closed.length ? '<h3>Uzavřené</h3><table><tr><th>Typ</th><th>Žádost</th><th>Vytvořeno</th><th>Uzavřeno</th><th>Výsledek</th></tr>' + closed.slice().reverse().map((t) => '<tr><td>' + esc(t.typ) + '</td><td>' + esc(t.zadostId ? reqLabel(t.zadostId) : '') + '</td><td>' + fmt(t.vytvoreno) + '</td><td>' + fmt(t.uzavreno) + '</td><td>' + esc(t.vysledek || '') + '</td></tr>').join('') + '</table>' : '');
  }

  function render() {
    const me = cur(), tabs = [...(TABS[me.role] || []), ...COMMON];
    if (!tab || !tabs.some((t) => t[0] === tab)) tab = tabs[0][0];
    $('user').innerHTML = users().map((u) => '<option value="' + u.id + '"' + (u.id === me.id ? ' selected' : '') + '>' + esc(u.label) + '</option>').join('');
    $('clock').textContent = fmt(S().now) + ' UTC';
    $('tabs').innerHTML = tabs.map((t) => '<button data-tab="' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>').join('');
    $('view').innerHTML = V[tab]();
    if (last) $('msg').innerHTML = '<div class="' + (last.ok ? 'ok' : 'err') + '">' + esc(last.text) + '</div>';
  }

  // ----- události -----
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.id === 'reset') { E.reset(); formState = {}; errors = {}; last = null; save(); render(); msg('Ukázková data obnovena.', true); return; }
    if (b.dataset.tab) { tab = b.dataset.tab; last = null; errors = {}; render(); return; }
    if (b.dataset.time) { const t = b.dataset.time; E.advance(t === '5m' ? 5 * M.MIN : parseInt(t, 10) * M.DAY); save(); render(); msg('Čas posunut na ' + fmt(S().now), true); return; }
    const a = b.dataset.act; if (!a) return; const me = cur(), id = b.dataset.id;
    if (a === 'demo') { const d = { 0: ['Algoritmy a datové struktury', 'Eva Procházková', M.ISBN.algo, '', '2020'], 1: ['Teorie procesního řízení', 'Karel Dvořák', M.ISBN.proc, '', '2018'], 2: ['Úvod do knihovnictví', 'Jan Starý', M.ISBN.fond, '', '2015'], 3: ['Vzácný svazek', 'Neznámý', '9788020000057', '', '1999'], 4: ['Časopis Čtenář', '', '', M.ISSN_CAS, '2024'] }[b.dataset.i]; formState = { nazev: d[0], autor: d[1], isbn: d[2], issn: d[3], rok: d[4] }; errors = {}; render(); return; }
    if (a === 'submit') {
      formState = { nazev: val('f-nazev'), autor: val('f-autor'), isbn: val('f-isbn'), issn: val('f-issn'), rok: val('f-rok') };
      const pay = (document.querySelector('input[name=pay]:checked') || {}).value;
      const r = E.submitRequest(me, formState, pay); errors = r.errors || {};
      if (r.ok) { msg('Žádost ' + r.request.cislo + ' byla přijata (stav: ' + r.request.stav + ').', true); formState = {}; errors = {}; save(); render(); } else { msg('Žádost nebyla odeslána: ' + Object.values(errors).join(' '), false); save(); render(); } return;
    }
    if (a === 'approve') return done(E.decideManually(me, id, 'approve'), 'Žádost schválena, proces pokračuje objednáním.');
    if (a === 'reject') return done(E.decideManually(me, id, 'reject', val('r-' + id)), 'Žádost zamítnuta, poplatek vrácen.');
    if (a === 'wait') return done(E.resolveDelay(me, id, { action: 'wait', note: val('d-' + id), newDate: val('nd-' + id) ? Date.parse(val('nd-' + id) + 'T08:00:00Z') : undefined }), 'Řešení zpoždění uloženo, běží nová lhůta.');
    if (a === 'storno-obj') return done(E.resolveDelay(me, id, { action: 'storno' }), 'Objednávka stornována, systém objednává u dalšího držitele.');
    if (a === 'ack') return done(E.closeInfoTask(me, id), 'Úkol vzat na vědomí.');
    if (a === 'saveSettings') { const keys = Object.keys(S().settings); let bad = null; keys.forEach((k) => { if (Number(val('s-' + k)) !== S().settings[k]) { const r = E.updateSetting(me, k, val('s-' + k)); if (!r.ok) bad = r.error; } }); return done(bad ? { ok: false, error: bad } : { ok: true }, 'Nastavení uloženo.'); }
    if (a === 'fillcode') { $('p-code').value = b.dataset.code; return; }
    if (a === 'receive') { const r = E.receiveShipment(me, val('p-code'), val('p-obal'), val('p-note')); return done(r, 'Zásilka převzata.'); }
    if (a === 'shelve') return done(E.confirmShelved(me, id, val('sh-' + id)), 'Umístění v regálu uloženo.');
    if (a === 'fillbook') { $('v-card').value = b.dataset.card; $('v-book').value = b.dataset.code; return; }
    if (a === 'issue') { const r = E.issueBook(me, { card: val('v-card'), bookCode: val('v-book'), manualEntry: $('v-manual').checked, approvedBy: val('v-appr') }); formState.receipt = r.ok ? r.receipt : ''; return done(r, 'Kniha vydána, výpůjčka zapsána na konto čtenáře.'); }
    if (a === 'st-cancel') return done(E.processStorno(me, id, 'cancel'), 'Storno potvrzeno.');
    if (a === 'st-return') return done(E.processStorno(me, id, 'return'), 'Dokument připraven k vrácení, partner informován.');
    if (a === 'st-missing') return done(E.processStorno(me, id, 'missing'));
    if (a === 'pconf') return done(E.partnerRespond(id, 'confirm', val('pc-' + id)), 'Partner potvrdil objednávku.');
    if (a === 'prej') return done(E.partnerRespond(id, 'reject'), 'Partner objednávku odmítl.');
  });
  document.addEventListener('change', (ev) => {
    if (ev.target.id === 'user') { userId = ev.target.value; localStorage.setItem(KEY + '-user', userId); tab = null; last = null; errors = {}; render(); }
    if (ev.target.dataset && ev.target.dataset.sim) { S().sim[ev.target.dataset.sim] = ev.target.checked; save(); }
  });
  render();
})();

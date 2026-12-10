/* Prototyp MVS – jádro procesu (TO-BE model z Úlohy 4, zadání z Úlohy 5).
   Čistá logika bez DOM, aby šla testovat v Node. Rozhraní IF-01..IF-07 jsou simulovaná. */
(function (root) {
  'use strict';
  const DAY = 86400000, MIN = 60000;
  class InterfaceError extends Error { constructor(m) { super(m); this.name = 'InterfaceError'; } }

  // ---------- pomocné funkce ----------
  const digits = (s) => String(s || '').replace(/[\s-]/g, '').toUpperCase();
  function isbn13ok(s) { if (!/^\d{13}$/.test(s)) return false; let t = 0; for (let i = 0; i < 12; i++) t += (i % 2 ? 3 : 1) * +s[i]; return (10 - t % 10) % 10 === +s[12]; }
  function isbn10ok(s) { if (!/^\d{9}[\dX]$/.test(s)) return false; let t = 0; for (let i = 0; i < 10; i++) t += (s[i] === 'X' ? 10 : +s[i]) * (10 - i); return t % 11 === 0; }
  function issnok(s) { if (!/^\d{7}[\dX]$/.test(s)) return false; let t = 0; for (let i = 0; i < 7; i++) t += +s[i] * (8 - i); const c = (11 - t % 11) % 11; return s[7] === (c === 10 ? 'X' : String(c)); }
  function mkIsbn13(p12) { let t = 0; for (let i = 0; i < 12; i++) t += (i % 2 ? 3 : 1) * +p12[i]; return p12 + ((10 - t % 10) % 10); }
  function mkIssn(p7) { let t = 0; for (let i = 0; i < 7; i++) t += +p7[i] * (8 - i); const c = (11 - t % 11) % 11; return p7.slice(0, 4) + '-' + p7.slice(4) + (c === 10 ? 'X' : c); }
  function addWorkingDays(ms, n) { let d = ms; while (n > 0) { d += DAY; const w = new Date(d).getUTCDay(); if (w !== 0 && w !== 6) n--; } return d; }
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

  // ---------- demo data ----------
  const ISBN = { fond: mkIsbn13('978802000001'), algo: mkIsbn13('978802000002'), proc: mkIsbn13('978802000003'), hist: mkIsbn13('978802000004'), vzacny: mkIsbn13('978802000005') };
  const ISSN_CAS = mkIssn('1234567');
  function freshState(now) {
    const t0 = now || Date.UTC(2026, 11, 7, 8, 0); // pondělí 7. 12. 2026 08:00 UTC
    return {
      now: t0, seq: {},
      settings: { prahAutoSchvaleni: 20, prahZamitnuti: 100, slaPotvrzeni: 2, slaDoruceni: 10, pripomenuti: 7, storno: 30, poplatek: 100, lhutaVypujcky: 21 },
      sim: { catalogDown: false, partnerDown: false, paymentDown: false },
      users: [
        { id: 'U-KOO', jmeno: 'Marie Koordinátorová', role: 'Koordinátor' },
        { id: 'U-POD', jmeno: 'Tomáš Podatelník', role: 'Podatelna' },
        { id: 'U-PUL', jmeno: 'Lucie Pultová', role: 'Pult' }],
      readers: [
        { id: 'R-1', jmeno: 'Jana', prijmeni: 'Nováková', email: 'jana@example.cz', telefon: '', cisloPrukazu: '1001', platnostPrukazu: Date.UTC(2027, 11, 31), dluhKc: 0, aktivni: true },
        { id: 'R-2', jmeno: 'Petr', prijmeni: 'Drobný', email: 'petr@example.cz', telefon: '', cisloPrukazu: '1002', platnostPrukazu: Date.UTC(2027, 11, 31), dluhKc: 15, aktivni: true },
        { id: 'R-3', jmeno: 'Eva', prijmeni: 'Středová', email: 'eva@example.cz', telefon: '', cisloPrukazu: '1003', platnostPrukazu: Date.UTC(2027, 11, 31), dluhKc: 60, aktivni: true },
        { id: 'R-4', jmeno: 'Karel', prijmeni: 'Dlužný', email: 'karel@example.cz', telefon: '', cisloPrukazu: '1004', platnostPrukazu: Date.UTC(2027, 11, 31), dluhKc: 150, aktivni: true },
        { id: 'R-5', jmeno: 'Marta', prijmeni: 'Prošlá', email: 'marta@example.cz', telefon: '', cisloPrukazu: '1005', platnostPrukazu: Date.UTC(2026, 0, 31), dluhKc: 0, aktivni: true }],
      fond: [{ isbn: ISBN.fond, nazev: 'Úvod do knihovnictví', autor: 'Jan Starý' }],
      holders: [
        { id: 'H-1', nazev: 'Univerzitní knihovna A', kontakt: 'mvs@knihovna-a.example', strukturovana: true },
        { id: 'H-2', nazev: 'Městská knihovna B', kontakt: 'mvs@knihovna-b.example', strukturovana: false },
        { id: 'H-3', nazev: 'Krajská knihovna C', kontakt: 'mvs@knihovna-c.example', strukturovana: true }],
      catalog: [
        { isbn: ISBN.algo, nazev: 'Algoritmy a datové struktury', autor: 'Eva Procházková', holders: ['H-1', 'H-2', 'H-3'] },
        { isbn: ISBN.proc, nazev: 'Teorie procesního řízení', autor: 'Karel Dvořák', holders: ['H-2'] },
        { isbn: ISBN.hist, nazev: 'Historie českých knihoven', autor: 'Marie Svobodová', holders: ['H-3', 'H-1'] },
        { issn: ISSN_CAS, nazev: 'Časopis Čtenář', autor: '', holders: ['H-1'] }],
      requests: [], payments: [], orders: [], shipments: [], loans: [], tasks: [], notifications: [], audit: [], pending: []
    };
  }

  // ---------- engine ----------
  function createEngine(initial) {
    let S = initial || freshState();
    const E = {};
    const id = (p) => { S.seq[p] = (S.seq[p] || 0) + 1; return p + '-' + S.seq[p]; };
    const byId = (arr, i) => S[arr].find((x) => x.id === i);
    const reqNo = () => { const n = (S.seq.reqno = (S.seq.reqno || 0) + 1); return 'MVS-' + new Date(S.now).getUTCFullYear() + '-' + String(n).padStart(4, '0'); };

    const PERM = {
      submitRequest: ['Čtenář'], decideManually: ['Koordinátor'], resolveDelay: ['Koordinátor'], closeInfoTask: ['Koordinátor'],
      updateSetting: ['Koordinátor'], viewMetrics: ['Koordinátor'], receiveShipment: ['Podatelna'], confirmShelved: ['Pult'],
      issueBook: ['Pult'], processStorno: ['Pult'], approveManualCard: ['Koordinátor'], viewAllRequests: ['Koordinátor', 'Podatelna', 'Pult']
    };
    const can = (user, action) => !!user && (PERM[action] || []).includes(user.role);
    const deny = () => ({ ok: false, error: 'Přístup odepřen: nemáte oprávnění k této akci.' });

    function audit(entity, entityId, action, user, oldV, newV) {
      S.audit.push({ id: id('AUD'), entita: entity, entitaId: entityId, akce: action, uzivatel: (user && user.id) || 'systém', cas: S.now, puvodni: oldV === undefined ? null : oldV, nova: newV === undefined ? null : newV });
    }
    function setStatus(obj, entity, status, user) { const old = obj.stav; obj.stav = status; obj.stavy = obj.stavy || []; obj.stavy.push({ stav: status, cas: S.now }); audit(entity, obj.id, 'změna stavu', user, old, status); }
    function notify(requestId, typ, komu, text, kanal) {
      const n = { id: id('NOT'), zadostId: requestId, typ, komu, kanal: kanal || 'e-mail', text, odeslano: S.now, stav: 'Odesláno' };
      S.notifications.push(n); return n;
    }
    function task(typ, role, requestId, note, extra) {
      const t = Object.assign({ id: id('TSK'), typ, role, zadostId: requestId, stav: 'Otevřen', vytvoreno: S.now, uzavreno: null, poznamka: note || '' }, extra || {});
      S.tasks.push(t); audit('Úkol', t.id, 'vytvořen: ' + typ, null, null, 'Otevřen'); return t;
    }
    function closeTask(t, user, result) { if (t.stav === 'Otevřen') { t.stav = 'Uzavřen'; t.uzavreno = S.now; t.vysledek = result || ''; audit('Úkol', t.id, 'uzavřen', user, 'Otevřen', 'Uzavřen'); } }

    // ---------- adaptéry (IF-01..IF-06) – výchozí simulace ----------
    const adapters = {
      catalogHas(r) { if (S.sim.catalogDown) throw new InterfaceError('Katalog knihovny je nedostupný (IF-01)'); return S.fond.some((f) => (r.isbn && f.isbn === r.isbn) || (r.issn && f.issn === r.issn) || (norm(f.nazev) === norm(r.nazev) && norm(f.autor) === norm(r.autor) && r.autor)); },
      readerDebt(rd) { if (S.sim.catalogDown) throw new InterfaceError('Čtenářská evidence je nedostupná (IF-02)'); return rd.dluhKc; },
      findHolders(r) { if (S.sim.catalogDown) throw new InterfaceError('Souborný katalog je nedostupný (IF-03)');
        const hit = S.catalog.find((c) => (r.isbn && c.isbn === r.isbn) || (r.issn && c.issn === r.issn) || (norm(c.nazev) === norm(r.nazev) && (!r.autor || norm(c.autor) === norm(r.autor))));
        return hit ? hit.holders.slice() : []; },
      sendOrder(o, h) { if (S.sim.partnerDown) throw new InterfaceError('Partnerská knihovna je nedostupná (IF-04)'); return true; },
      refund(p) { if (S.sim.paymentDown) throw new InterfaceError('Platební brána je nedostupná (IF-06)'); return true; }
    };
    E.adapters = adapters;

    // ---------- opakování při chybě rozhraní (NFR-07) ----------
    const stepFns = {
      'ST-01': (rid) => doEvaluate(byId('requests', rid)),
      'ST-02': (rid) => doStartOrdering(byId('requests', rid)),
      'ST-03': (rid) => doOrderNext(byId('requests', rid)),
      'ST-06': (rid) => doRefund(byId('requests', rid))
    };
    function guard(step, rid) {
      try { stepFns[step](rid); return true; }
      catch (e) {
        if (e.name !== 'InterfaceError') throw e;
        let p = S.pending.find((x) => x.step === step && x.rid === rid);
        if (!p) { p = { step, rid, retries: 0, nextAt: S.now + 5 * MIN, chyba: e.message }; S.pending.push(p); audit('Žádost', rid, 'chyba rozhraní ' + step + ': ' + e.message + ' – opakování za 5 min', null); }
        return false;
      }
    }
    function processPending() {
      S.pending.slice().forEach((p) => {
        if (S.now < p.nextAt) return;
        p.retries++;
        try { stepFns[p.step](p.rid); S.pending.splice(S.pending.indexOf(p), 1); audit('Žádost', p.rid, 'opakování ' + p.step + ' úspěšné (pokus ' + p.retries + ')', null); }
        catch (e) {
          if (e.name !== 'InterfaceError') throw e;
          if (p.retries >= 3) { S.pending.splice(S.pending.indexOf(p), 1); task('Chyba rozhraní', 'Koordinátor', p.rid, p.step + ': ' + e.message + ' (po 3 opakováních)'); audit('Žádost', p.rid, 'krok ' + p.step + ' selhal po 3 opakováních', null); }
          else { p.nextAt = S.now + 5 * MIN; p.chyba = e.message; }
        }
      });
    }

    // ---------- UC-01: podání žádosti ----------
    E.submitRequest = function (user, input, paymentOutcome) {
      if (!can(user, 'submitRequest')) return deny();
      const rd = byId('readers', user.id);
      if (!rd || !rd.aktivni || rd.platnostPrukazu < S.now) return { ok: false, errors: { prukaz: 'Čtenářský průkaz je neplatný, žádost nelze podat.' } };
      const errors = {};
      const nazev = String(input.nazev || '').trim(), autor = String(input.autor || '').trim();
      const isbn = digits(input.isbn), issn = digits(input.issn);
      if (!nazev) errors.nazev = 'Název je povinný.';
      if (!autor && !isbn && !issn) errors.autor = 'Zadejte alespoň jeden z údajů: autor, ISBN, ISSN.';
      if (isbn && !(isbn13ok(isbn) || isbn10ok(isbn))) errors.isbn = 'ISBN má neplatný formát nebo kontrolní číslici.';
      if (issn && !issnok(issn)) errors.issn = 'ISSN má neplatný formát nebo kontrolní číslici.';
      const rok = input.rok === '' || input.rok == null ? null : Number(input.rok);
      if (rok !== null && (!Number.isInteger(rok) || rok < 1450 || rok > new Date(S.now).getUTCFullYear() + 1)) errors.rok = 'Rok vydání je mimo povolený rozsah.';
      if (Object.keys(errors).length) return { ok: false, errors };
      if (paymentOutcome !== 'ok') return { ok: false, errors: { platba: 'Platba nebyla dokončena, žádost nebyla vytvořena.' } };
      const pay = { id: id('PAY'), zadostId: null, castkaKc: S.settings.poplatek, stav: 'Uhrazena', externiReference: 'GW-' + Math.floor(S.now / 1000) + '-' + (S.seq.PAY || 0), datumPlatby: S.now, datumVraceni: null };
      S.payments.push(pay);
      const req = { id: id('REQ'), cislo: reqNo(), ctenarId: rd.id, nazev, autor, isbn: isbn || '', issn: issn || '', rok, stav: 'Přijata', vysledekTriaze: null, duvodZamitnuti: '', vytvoreno: S.now, uzavreno: null, stavy: [{ stav: 'Přijata', cas: S.now }], queue: [], tried: [] };
      S.requests.push(req); pay.zadostId = req.id;
      audit('Žádost', req.id, 'vytvořena', user, null, 'Přijata');
      guard('ST-01', req.id);
      return { ok: true, request: req };
    };

    // ST-01 Vyhodnotit žádost podle pravidel
    function doEvaluate(req) {
      const rd = byId('readers', req.ctenarId);
      const inFond = adapters.catalogHas(req);
      const dluh = adapters.readerDebt(rd);
      const s = S.settings;
      let res, why;
      if (inFond) { res = 'Zamítnout'; why = 'dokument je ve fondu knihovny'; }
      else if (dluh > s.prahZamitnuti) { res = 'Zamítnout'; why = 'dluh ' + dluh + ' Kč převyšuje ' + s.prahZamitnuti + ' Kč'; }
      else if (dluh > s.prahAutoSchvaleni) { res = 'Posoudit ručně'; why = 'dluh ' + dluh + ' Kč (' + s.prahAutoSchvaleni + '–' + s.prahZamitnuti + ' Kč)'; }
      else { res = 'Schválit'; why = dluh > 0 ? 'drobný dluh ' + dluh + ' Kč je tolerován' : 'bez závad'; }
      req.vysledekTriaze = res; audit('Žádost', req.id, 'vyhodnocení: ' + res + ' (' + why + ')', null);
      if (res === 'Zamítnout') return rejectRequest(req, why);
      if (res === 'Posoudit ručně') { setStatus(req, 'Žádost', 'K posouzení'); task('Posoudit žádost', 'Koordinátor', req.id, why); return; }
      setStatus(req, 'Žádost', 'Schválena'); guard('ST-02', req.id);
    }

    // ST-06 zamítnutí + vrácení poplatku
    function rejectRequest(req, reason, user) {
      req.duvodZamitnuti = reason;
      if (req.stav !== 'Zamítnuta') setStatus(req, 'Žádost', 'Zamítnuta', user);
      req.uzavreno = S.now;
      notify(req.id, 'Zamítnutí', 'čtenář', 'Žádost ' + req.cislo + ' byla zamítnuta: ' + reason + '. Poplatek bude vrácen.');
      guard('ST-06', req.id);
    }
    function doRefund(req) {
      const p = S.payments.find((x) => x.zadostId === req.id);
      if (p && p.stav === 'Uhrazena') { adapters.refund(p); p.stav = 'Vrácena'; p.datumVraceni = S.now; audit('Platba', p.id, 'poplatek vrácen', null, 'Uhrazena', 'Vrácena'); }
    }

    // ---------- UC-02: ruční posouzení ----------
    E.decideManually = function (user, taskId, decision, reason) {
      if (!can(user, 'decideManually')) return deny();
      const t = byId('tasks', taskId); if (!t || t.typ !== 'Posoudit žádost') return { ok: false, error: 'Úkol neexistuje.' };
      if (t.stav !== 'Otevřen') return { ok: false, error: 'Žádost už byla vyřízena.' };
      const req = byId('requests', t.zadostId);
      if (decision === 'reject') {
        if (!reason || reason.trim().length < 10) return { ok: false, error: 'Zamítnutí vyžaduje důvod (nejméně 10 znaků).' };
        closeTask(t, user, 'zamítnuto'); rejectRequest(req, reason.trim(), user); return { ok: true };
      }
      closeTask(t, user, 'schváleno'); setStatus(req, 'Žádost', 'Schválena', user); guard('ST-02', req.id); return { ok: true };
    };

    // ST-02 + ST-03 objednávání
    function doStartOrdering(req) { req.queue = adapters.findHolders(req); req.tried = []; audit('Žádost', req.id, 'držitelé nalezeni: ' + req.queue.length, null); guard('ST-03', req.id); }
    function doOrderNext(req, opts) {
      let next = req.queue.find((h) => !req.tried.includes(h));
      if (!next && opts && opts.allowReuse && req.tried.length) next = req.tried[req.tried.length - 1];
      if (!next) return rejectRequest(req, 'dokument nemá žádný další dostupný držitel');
      const holder = byId('holders', next);
      const o = { id: id('ORD'), zadostId: req.id, drzitelId: next, poradi: S.orders.filter((x) => x.zadostId === req.id).length + 1, stav: 'Odeslána', odeslano: S.now, odpovedPrijata: null, ocekavaneDoruceni: null, doruceno: null, deadlinePotvrzeni: addWorkingDays(S.now, S.settings.slaPotvrzeni), deadlineDoruceni: null, kodPruvodky: null, podminky: null };
      adapters.sendOrder(o, holder);              // může vyvolat InterfaceError → objednávka vznikne až po úspěšném odeslání
      S.orders.push(o); req.tried.push(next);
      audit('Objednávka', o.id, 'odeslána držiteli ' + holder.nazev, null, null, 'Odeslána');
      if (req.stav !== 'Objednána') setStatus(req, 'Žádost', 'Objednána');
    }
    function orderNext(req, opts) { if (opts) { try { doOrderNext(req, opts); return true; } catch (e) { if (e.name !== 'InterfaceError') throw e; return guard('ST-03', req.id); } } return guard('ST-03', req.id); }

    // FR-16 odpověď partnera
    E.partnerRespond = function (orderId, answer, podminky) {
      const o = byId('orders', orderId); if (!o) return { ok: false, error: 'Objednávka neexistuje.' };
      if (o.stav !== 'Odeslána') return { ok: false, error: 'Objednávka už není ve stavu Odeslána (je ' + o.stav + ').' };
      const req = byId('requests', o.zadostId);
      o.odpovedPrijata = S.now;
      if (answer === 'confirm') {
        o.stav = 'Potvrzena'; o.podminky = podminky || null; o.deadlineDoruceni = addWorkingDays(S.now, S.settings.slaDoruceni); o.ocekavaneDoruceni = o.deadlineDoruceni; o.kodPruvodky = 'PRV-' + o.id.split('-')[1];
        audit('Objednávka', o.id, 'potvrzena partnerem', null, 'Odeslána', 'Potvrzena');
        notify(req.id, 'Stav objednávky', 'čtenář', 'Objednávka ' + req.cislo + ' byla potvrzena, očekávané doručení do ' + new Date(o.ocekavaneDoruceni).toISOString().slice(0, 10) + '.'); // ST-04
      } else {
        o.stav = 'Odmítnuta'; audit('Objednávka', o.id, 'odmítnuta partnerem', null, 'Odeslána', 'Odmítnuta');
        orderNext(req);
      }
      return { ok: true };
    };

    // ---------- UC-05: zpoždění ----------
    E.resolveDelay = function (user, taskId, data) {
      if (!can(user, 'resolveDelay')) return deny();
      const t = byId('tasks', taskId); if (!t || t.typ !== 'Vyřešit zpoždění zásilky') return { ok: false, error: 'Úkol neexistuje.' };
      if (t.stav !== 'Otevřen') return { ok: false, error: 'Úkol už je uzavřen.' };
      const o = byId('orders', t.objednavkaId), req = byId('requests', t.zadostId);
      if (data.action === 'storno') { // FR-22
        closeTask(t, user, 'objednávka stornována'); o.stav = 'Stornována'; audit('Objednávka', o.id, 'stornována koordinátorem', user, 'Potvrzena', 'Stornována');
        notify(req.id, 'Storno objednávky', 'partner', 'Storno objednávky ' + o.id); orderNext(req); return { ok: true };
      }
      if (!data.note || !data.note.trim()) return { ok: false, error: 'Zapište výsledek řešení zpoždění.' };
      closeTask(t, user, data.note); o.deadlineDoruceni = addWorkingDays(S.now, S.settings.slaDoruceni); o.ocekavaneDoruceni = data.newDate || o.deadlineDoruceni; o.zpozdeniPoznamka = data.note;
      audit('Objednávka', o.id, 'zpoždění vyřešeno: ' + data.note + '; nová lhůta ' + new Date(o.deadlineDoruceni).toISOString().slice(0, 10), user); return { ok: true };
    };
    E.closeInfoTask = function (user, taskId) { if (!can(user, 'closeInfoTask')) return deny(); const t = byId('tasks', taskId); if (!t) return { ok: false, error: 'Úkol neexistuje.' }; closeTask(t, user, 'vzato na vědomí'); return { ok: true }; };

    // ---------- UC-03: příjem zásilky ----------
    E.findShipmentOrder = function (code) {
      const c = String(code || '').trim().toUpperCase();
      let o = S.orders.find((x) => x.kodPruvodky === c);
      if (!o) { const r = S.requests.find((x) => x.cislo.toUpperCase() === c); if (r) o = S.orders.filter((x) => x.zadostId === r.id).slice(-1)[0]; }
      return o || null;
    };
    E.receiveShipment = function (user, code, stavObalu, poznamka) {
      if (!can(user, 'receiveShipment')) return deny();
      const o = E.findShipmentOrder(code);
      if (!o) return { ok: false, error: 'Zásilka s tímto kódem nebyla nalezena. Zadejte číslo žádosti, nebo to nahlaste koordinátorovi.' };
      if (o.stav !== 'Potvrzena') return { ok: false, error: o.stav === 'Doručena' ? 'Tato zásilka už byla naskenována, druhá výpůjčka se nezakládá.' : 'Zásilka nebyla očekávána (objednávka je ve stavu ' + o.stav + ').' };
      if (stavObalu !== 'V pořádku' && stavObalu !== 'Poškozená') return { ok: false, error: 'Zvolte stav obalu.' };
      if (stavObalu === 'Poškozená' && !(poznamka && poznamka.trim())) return { ok: false, error: 'U poškozené zásilky je poznámka povinná.' };
      const req = byId('requests', o.zadostId);
      const sh = { id: id('SHP'), objednavkaId: o.id, kodPruvodky: o.kodPruvodky, stavObalu, poznamka: poznamka || '', prevzato: S.now, prevzalUzivatelId: user.id }; S.shipments.push(sh);
      S.tasks.filter((t) => t.typ === 'Vyřešit zpoždění zásilky' && t.objednavkaId === o.id && t.stav === 'Otevřen').forEach((t) => closeTask(t, null, 'zásilka mezitím dorazila'));
      if (stavObalu === 'Poškozená') {
        o.stav = 'Odmítnuta'; audit('Objednávka', o.id, 'zásilka poškozená: ' + poznamka, user, 'Potvrzena', 'Odmítnuta');
        task('Poškozená zásilka (informace)', 'Koordinátor', req.id, poznamka);
        orderNext(req, { allowReuse: true });
        return { ok: true, damaged: true, message: 'Poškozená zásilka odmítnuta, systém zahájil novou objednávku a upozornil koordinátora.' };
      }
      o.stav = 'Doručena'; o.doruceno = S.now; setStatus(req, 'Žádost', 'Zásilka převzata', user);
      // paralelní větev: ST-07 založit výpůjčku + ST-08 avízo
      const loan = { id: id('LOAN'), zadostId: req.id, ctenarId: req.ctenarId, kodExemplare: 'EX-' + o.id.split('-')[1], stav: 'Připravena', podminky: o.podminky || 'Prezenčně', lhutaVyzvednuti: S.now + S.settings.storno * DAY, vydano: null, terminVraceni: null, umisteniRegal: '', avizoAt: S.now, pripomenuto: false, stavy: [{ stav: 'Připravena', cas: S.now }] };
      S.loans.push(loan); audit('Výpůjčka', loan.id, 'založena automaticky', null, null, 'Připravena');
      notify(req.id, 'Avízo', 'čtenář', 'Kniha k žádosti ' + req.cislo + ' je připravena k vyzvednutí do ' + new Date(loan.lhutaVyzvednuti).toISOString().slice(0, 10) + '.', 'e-mail');
      return { ok: true, loan, message: 'Zásilka převzata. Výpůjčka ' + loan.id + ' založena, čtenář avizován. Předejte knihu na pult (exemplář ' + loan.kodExemplare + ').' };
    };
    E.confirmShelved = function (user, loanId, shelf) { if (!can(user, 'confirmShelved')) return deny(); const l = byId('loans', loanId); if (!l) return { ok: false, error: 'Výpůjčka neexistuje.' }; l.umisteniRegal = shelf || ''; audit('Výpůjčka', l.id, 'uloženo do regálu: ' + (shelf || '–'), user); return { ok: true }; };

    // ---------- UC-04: vydání ----------
    E.issueBook = function (user, o) {
      if (!can(user, 'issueBook')) return deny();
      let rd = null;
      if (o.manualEntry) { if (!o.approvedBy || !can(byId('users', o.approvedBy) || {}, 'approveManualCard')) return { ok: false, error: 'Ruční zadání čísla průkazu vyžaduje potvrzení koordinátora.' }; audit('Čtenář', String(o.card), 'ruční zadání průkazu schválil ' + o.approvedBy, user); }
      if (!o.card) return { ok: false, error: 'Vydání vyžaduje načtený čtenářský průkaz.' };
      rd = S.readers.find((x) => x.cisloPrukazu === String(o.card).trim());
      if (!rd) return { ok: false, error: 'Průkaz nebyl rozpoznán.' };
      if (!rd.aktivni || rd.platnostPrukazu < S.now) return { ok: false, error: 'Průkaz je neplatný (prošlá platnost).' };
      const loan = S.loans.find((l) => l.ctenarId === rd.id && l.stav === 'Připravena');
      if (!loan) return { ok: false, error: 'Čtenář nemá připravenou výpůjčku.' };
      if (!o.bookCode) return { ok: false, error: 'Naskenujte čárový kód knihy.' };
      if (String(o.bookCode).trim().toUpperCase() !== loan.kodExemplare) return { ok: false, error: 'Kniha neodpovídá výpůjčce (očekáván exemplář ' + loan.kodExemplare + ').' };
      const old = loan.stav; loan.stav = 'Vydána'; loan.vydano = S.now; loan.terminVraceni = S.now + S.settings.lhutaVypujcky * DAY; loan.stavy.push({ stav: 'Vydána', cas: S.now }); audit('Výpůjčka', loan.id, 'vydána čtenáři ' + rd.id, user, old, 'Vydána');
      const req = byId('requests', loan.zadostId); setStatus(req, 'Žádost', 'Vydána', user); req.uzavreno = S.now;
      S.tasks.filter((t) => t.typ === 'Stornovat nevyzvednutou výpůjčku' && t.vypujckaId === loan.id && t.stav === 'Otevřen').forEach((t) => closeTask(t, null, 'čtenář se dostavil'));
      const receipt = 'POTVRZENÍ O VÝPŮJČCE ' + loan.id + ' | čtenář ' + rd.jmeno + ' ' + rd.prijmeni + ' | exemplář ' + loan.kodExemplare + ' | vydáno ' + new Date(loan.vydano).toISOString().slice(0, 10) + ' | vrátit do ' + new Date(loan.terminVraceni).toISOString().slice(0, 10) + ' | podmínky: ' + loan.podminky;
      notify(req.id, 'Potvrzení o výpůjčce', 'čtenář', receipt);
      return { ok: true, loan, receipt };
    };

    // ---------- UC-06: storno nevyzvednuté ----------
    E.processStorno = function (user, taskId, step, note) {
      if (!can(user, 'processStorno')) return deny();
      const t = byId('tasks', taskId); if (!t || t.typ !== 'Stornovat nevyzvednutou výpůjčku') return { ok: false, error: 'Úkol neexistuje.' };
      if (t.stav !== 'Otevřen') return { ok: false, error: 'Úkol už není aktuální (čtenář se mohl dostavit).' };
      const loan = byId('loans', t.vypujckaId), req = byId('requests', t.zadostId);
      if (step === 'missing') { task('Incident', 'Koordinátor', req.id, 'Kniha ' + loan.kodExemplare + ' chybí v regálu. ' + (note || '')); audit('Výpůjčka', loan.id, 'incident: kniha chybí v regálu', user); return { ok: true, message: 'Incident zapsán, koordinátor upozorněn.' }; }
      if (step === 'cancel') { loan.stav = 'Nevyzvednuta'; loan.stavy.push({ stav: 'Nevyzvednuta', cas: S.now }); audit('Výpůjčka', loan.id, 'stornována', user, 'Připravena', 'Nevyzvednuta'); setStatus(req, 'Žádost', 'Nevyzvednuta', user); req.uzavreno = S.now; t.krok = 'storno potvrzeno'; return { ok: true }; }
      if (step === 'return') { if (loan.stav !== 'Nevyzvednuta') return { ok: false, error: 'Nejprve potvrďte storno.' }; loan.stav = 'Připravena k vrácení'; loan.stavy.push({ stav: 'Připravena k vrácení', cas: S.now }); audit('Výpůjčka', loan.id, 'připravena k vrácení', user, 'Nevyzvednuta', 'Připravena k vrácení'); closeTask(t, user, 'připraveno k vrácení'); const o = S.orders.filter((x) => x.zadostId === req.id).slice(-1)[0]; notify(req.id, 'Vrácení dokumentu', 'partner', 'Dokument k objednávce ' + (o && o.id) + ' je připraven k vrácení.'); return { ok: true }; }
      return { ok: false, error: 'Neznámý krok.' };
    };

    // ---------- nastavení, metriky ----------
    E.updateSetting = function (user, key, value) {
      if (!can(user, 'updateSetting')) return deny();
      if (!(key in S.settings)) return { ok: false, error: 'Neznámé nastavení.' };
      const v = Number(value); if (!Number.isFinite(v) || v < 0) return { ok: false, error: 'Hodnota musí být nezáporné číslo.' };
      const old = S.settings[key]; S.settings[key] = v; audit('Nastavení', key, 'změna nastavení', user, old, v); return { ok: true };
    };
    E.metrics = function () {
      const closedA = S.requests.filter((r) => r.stav === 'Vydána');
      const avgDays = closedA.length ? closedA.reduce((a, r) => a + (r.uzavreno - r.vytvoreno) / DAY, 0) / closedA.length : null;
      const ordered = S.requests.filter((r) => S.orders.some((o) => o.zadostId === r.id));
      const delayed = ordered.filter((r) => S.tasks.some((t) => t.zadostId === r.id && t.typ === 'Vyřešit zpoždění zásilky'));
      const sent = S.orders.length, inTime = S.orders.filter((o) => o.odpovedPrijata && o.odpovedPrijata <= o.deadlinePotvrzeni).length;
      const pick = S.requests.filter((r) => r.stav === 'Vydána' || r.stav === 'Nevyzvednuta');
      const noPick = pick.filter((r) => r.stav === 'Nevyzvednuta').length;
      const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
      return { prumernaDoba: avgDays === null ? null : Math.round(avgDays * 10) / 10, zadostiCelkem: S.requests.length, podilUrgenci: pct(delayed.length, ordered.length), podilPotvrzenychDo2Dnu: pct(inTime, sent), podilNevyzvednutych: pct(noPick, pick.length), uzavrenych: closedA.length };
    };

    // ---------- plánovač lhůt (ST-10) a čas ----------
    function scheduler() {
      processPending();
      S.orders.filter((o) => o.stav === 'Odeslána' && S.now >= o.deadlinePotvrzeni).forEach((o) => { // FR-17
        const req = byId('requests', o.zadostId); o.stav = 'Stornována'; audit('Objednávka', o.id, 'stornována: nepotvrzena v SLA', null, 'Odeslána', 'Stornována');
        notify(req.id, 'Storno objednávky', 'partner', 'Storno objednávky ' + o.id + ' (bez potvrzení v lhůtě).'); orderNext(req);
      });
      S.orders.filter((o) => o.stav === 'Potvrzena' && o.deadlineDoruceni && S.now >= o.deadlineDoruceni).forEach((o) => { // FR-20
        if (!S.tasks.some((t) => t.typ === 'Vyřešit zpoždění zásilky' && t.objednavkaId === o.id && t.stav === 'Otevřen')) task('Vyřešit zpoždění zásilky', 'Koordinátor', o.zadostId, 'Zásilka ' + o.kodPruvodky + ' nedorazila v lhůtě', { objednavkaId: o.id });
      });
      S.loans.filter((l) => l.stav === 'Připravena').forEach((l) => {
        if (!l.pripomenuto && S.now >= l.avizoAt + S.settings.pripomenuti * DAY) { l.pripomenuto = true; notify(l.zadostId, 'Připomenutí', 'čtenář', 'Připomínáme: kniha k výpůjčce ' + l.id + ' čeká na vyzvednutí.'); }
        if (S.now >= l.avizoAt + S.settings.storno * DAY && !S.tasks.some((t) => t.typ === 'Stornovat nevyzvednutou výpůjčku' && t.vypujckaId === l.id)) task('Stornovat nevyzvednutou výpůjčku', 'Pult', l.zadostId, 'Lhůta ' + S.settings.storno + ' dnů uplynula', { vypujckaId: l.id });
      });
    }
    E.advance = function (ms) {
      let left = ms;
      while (left > 0) { const step = Math.min(left, S.pending.length ? 5 * MIN : DAY); S.now += step; left -= step; scheduler(); }
      return S.now;
    };
    E.setNow = (ms) => { S.now = ms; };
    E.runScheduler = scheduler;

    // ---------- dotazy a stav ----------
    E.state = () => S;
    E.loadState = (st) => { S = st; };
    E.reset = (now) => { S = freshState(now); };
    E.listRequests = (user) => { if (!user) return []; if (user.role === 'Čtenář') return S.requests.filter((r) => r.ctenarId === user.id); return can(user, 'viewAllRequests') ? S.requests.slice() : []; };
    E.listTasks = (user, role) => (can(user, 'decideManually') || user.role === role ? S.tasks.filter((t) => t.role === (role || user.role)) : []);
    E.can = can; E.addWorkingDays = addWorkingDays;
    return E;
  }
  const api = { createEngine, freshState, addWorkingDays, isbn13ok, isbn10ok, issnok, ISBN, ISSN_CAS, DAY, MIN, InterfaceError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MVS = api;
})(typeof window !== 'undefined' ? window : globalThis);

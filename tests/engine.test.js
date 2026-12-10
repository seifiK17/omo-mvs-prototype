const test = require('node:test');
const assert = require('node:assert');
const M = require('../src/engine.js');
const DAY = M.DAY;

function setup(now) {
  const e = M.createEngine(M.freshState(now));
  const S = e.state();
  const U = { coord: S.users[0], pod: S.users[1], pult: S.users[2] };
  const reader = (n) => ({ id: 'R-' + n, role: 'Čtenář' });
  const algo = { nazev: 'Algoritmy a datové struktury', autor: 'Eva Procházková', isbn: M.ISBN.algo, issn: '', rok: 2020 };
  return { e, S, U, reader, algo };
}
const pending = (S, ...ids) => S.orders.filter((o) => ids.includes(o.stav));

test('AC-01 validace: chybějící název a špatná kontrolní číslice ISBN', () => {
  const { e, reader, S } = setup();
  let r = e.submitRequest(reader(1), { nazev: '', autor: 'X', isbn: '', issn: '', rok: '' }, 'ok');
  assert.equal(r.ok, false); assert.ok(r.errors.nazev);
  r = e.submitRequest(reader(1), { nazev: 'Kniha', autor: '', isbn: '9788020000018', issn: '', rok: '' }, 'ok');
  assert.equal(r.ok, false); assert.ok(r.errors.isbn);
  r = e.submitRequest(reader(1), { nazev: 'Kniha', autor: '', isbn: '', issn: '', rok: '' }, 'ok');
  assert.ok(r.errors.autor, 'je nutné aspoň jedno z autor/ISBN/ISSN');
  assert.equal(S.requests.length, 0);
});

test('AC-03 platba selže → žádost nevznikne, nic nezůstane', () => {
  const { e, reader, algo, S } = setup();
  const r = e.submitRequest(reader(1), algo, 'fail');
  assert.equal(r.ok, false); assert.ok(r.errors.platba);
  assert.equal(S.requests.length, 0); assert.equal(S.payments.length, 0);
});

test('AC-04 prošlý průkaz nemůže podat žádost', () => {
  const { e, reader, algo } = setup();
  const r = e.submitRequest(reader(5), algo, 'ok');
  assert.equal(r.ok, false); assert.ok(r.errors.prukaz);
});

test('S1 HAPPY PATH: žádost → objednávka → potvrzení → zásilka → vydání (AC-02, 09, 10, 16, 18, 21)', () => {
  const { e, S, U, reader, algo } = setup();
  const res = e.submitRequest(reader(1), algo, 'ok');
  assert.ok(res.ok); const req = res.request;
  assert.match(req.cislo, /^MVS-2026-\d{4}$/);
  assert.equal(req.vysledekTriaze, 'Schválit');
  assert.equal(req.stav, 'Objednána');
  const o = S.orders[0]; assert.equal(o.stav, 'Odeslána'); assert.equal(o.drzitelId, 'H-1'); assert.ok(o.odeslano);
  assert.equal(S.payments[0].stav, 'Uhrazena');
  assert.ok(e.partnerRespond(o.id, 'confirm', 'Prezenčně').ok);
  assert.equal(o.stav, 'Potvrzena');
  assert.ok(S.notifications.some((n) => n.typ === 'Stav objednávky'));
  const rec = e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku', '');
  assert.ok(rec.ok); assert.equal(req.stav, 'Zásilka převzata');
  const loan = S.loans[0]; assert.equal(loan.stav, 'Připravena'); assert.equal(loan.podminky, 'Prezenčně');
  assert.ok(S.notifications.some((n) => n.typ === 'Avízo'));
  assert.equal(loan.lhutaVyzvednuti, loan.avizoAt + 30 * DAY);
  assert.ok(e.confirmShelved(U.pult, loan.id, 'A-12').ok);
  const iss = e.issueBook(U.pult, { card: '1001', bookCode: loan.kodExemplare });
  assert.ok(iss.ok, iss.error); assert.equal(loan.stav, 'Vydána'); assert.ok(loan.terminVraceni > loan.vydano);
  assert.equal(req.stav, 'Vydána'); assert.ok(req.uzavreno);
  assert.ok(S.notifications.some((n) => n.typ === 'Potvrzení o výpůjčce'));
  const m = e.metrics(); assert.equal(m.uzavrenych, 1);
});

test('AC-05/06/07 triáž: ve fondu, dluh 150, dluh 60, dluh 15', () => {
  const { e, S, reader } = setup();
  const fond = e.submitRequest(reader(1), { nazev: 'Úvod do knihovnictví', autor: 'Jan Starý', isbn: M.ISBN.fond, issn: '', rok: '' }, 'ok').request;
  assert.equal(fond.stav, 'Zamítnuta'); assert.match(fond.duvodZamitnuti, /ve fondu/);
  const dl150 = e.submitRequest(reader(4), { nazev: 'Algoritmy a datové struktury', autor: 'Eva Procházková', isbn: M.ISBN.algo, issn: '', rok: '' }, 'ok').request;
  assert.equal(dl150.stav, 'Zamítnuta');
  const p150 = S.payments.find((p) => p.zadostId === dl150.id); assert.equal(p150.stav, 'Vrácena');
  assert.ok(S.notifications.some((n) => n.zadostId === dl150.id && n.typ === 'Zamítnutí'));
  const dl60 = e.submitRequest(reader(3), { nazev: 'Algoritmy a datové struktury', autor: 'Eva Procházková', isbn: M.ISBN.algo, issn: '', rok: '' }, 'ok').request;
  assert.equal(dl60.stav, 'K posouzení');
  const dl15 = e.submitRequest(reader(2), { nazev: 'Algoritmy a datové struktury', autor: 'Eva Procházková', isbn: M.ISBN.algo, issn: '', rok: '' }, 'ok').request;
  assert.equal(dl15.stav, 'Objednána');
});

test('hraniční hodnoty prahů: 20 Kč se schválí, 21 jde k posouzení, 100 jde k posouzení, 101 se zamítne', () => {
  const { e, S, reader, algo } = setup();
  const run = (dluh) => { S.readers[0].dluhKc = dluh; return e.submitRequest(reader(1), algo, 'ok').request.vysledekTriaze; };
  assert.equal(run(20), 'Schválit'); assert.equal(run(21), 'Posoudit ručně');
  assert.equal(run(100), 'Posoudit ručně'); assert.equal(run(101), 'Zamítnout');
});

test('AC-08 ruční posouzení: schválení, zamítnutí s důvodem, oprávnění', () => {
  const { e, S, U, reader, algo } = setup();
  e.submitRequest(reader(3), algo, 'ok'); e.submitRequest(reader(3), algo, 'ok');
  const [t1, t2] = S.tasks.filter((t) => t.typ === 'Posoudit žádost');
  assert.equal(e.decideManually(reader(1), t1.id, 'approve').ok, false, 'čtenář nesmí rozhodovat');
  assert.equal(e.decideManually(U.coord, t2.id, 'reject', 'krátce').ok, false, 'důvod < 10 znaků');
  assert.ok(e.decideManually(U.coord, t2.id, 'reject', 'opakované dluhy čtenáře').ok);
  assert.equal(S.requests[1].stav, 'Zamítnuta'); assert.equal(S.payments[1].stav, 'Vrácena');
  assert.ok(e.decideManually(U.coord, t1.id, 'approve').ok);
  assert.equal(S.requests[0].stav, 'Objednána');
  assert.equal(e.decideManually(U.coord, t1.id, 'approve').ok, false, 'už vyřízeno');
});

test('AC-11 SLA: objednávka odeslaná v pátek 10:00 → storno až v úterý 10:00 (2 pracovní dny)', () => {
  const { e, S, reader, algo } = setup(Date.UTC(2026, 11, 11, 10, 0)); // pátek
  e.submitRequest(reader(1), algo, 'ok');
  const o1 = S.orders[0];
  e.advance(3 * DAY); // pondělí 10:00
  assert.equal(o1.stav, 'Odeslána', 'v pondělí ještě ne');
  e.advance(DAY - 1); assert.equal(o1.stav, 'Odeslána');
  e.advance(1); // úterý 10:00
  assert.equal(o1.stav, 'Stornována');
  assert.equal(S.orders.length, 2); assert.equal(S.orders[1].drzitelId, 'H-2');
  assert.ok(S.notifications.some((n) => n.komu === 'partner' && n.typ === 'Storno objednávky'));
});

test('AC-12 odmítnutí posledním držitelem → zamítnutí a vrácení poplatku', () => {
  const { e, S, reader } = setup();
  const req = e.submitRequest(reader(1), { nazev: 'Teorie procesního řízení', autor: 'Karel Dvořák', isbn: M.ISBN.proc, issn: '', rok: '' }, 'ok').request;
  e.partnerRespond(S.orders[0].id, 'reject');
  assert.equal(req.stav, 'Zamítnuta'); assert.equal(S.payments[0].stav, 'Vrácena');
});

test('žádný držitel v katalogu → zamítnutí s vrácením poplatku', () => {
  const { e, S, reader } = setup();
  const req = e.submitRequest(reader(1), { nazev: 'Vzácný svazek', autor: 'Nikdo', isbn: M.ISBN.vzacny, issn: '', rok: '' }, 'ok').request;
  assert.equal(req.stav, 'Zamítnuta'); assert.equal(S.payments[0].stav, 'Vrácena');
});

test('AC-14/15 zpoždění zásilky: úkol po 10 pracovních dnech, vyřešení, storno', () => {
  const { e, S, U, reader, algo } = setup();
  const req = e.submitRequest(reader(1), algo, 'ok').request;
  const o = S.orders[0]; e.partnerRespond(o.id, 'confirm', 'Absenčně');
  e.advance(13 * DAY); // 10 pracovních dnů od pondělí = pondělí +14 dnů; po 13 dnech ještě ne
  assert.equal(S.tasks.filter((t) => t.typ === 'Vyřešit zpoždění zásilky').length, 0);
  e.advance(DAY);
  const t = S.tasks.find((x) => x.typ === 'Vyřešit zpoždění zásilky'); assert.ok(t);
  assert.equal(e.resolveDelay(U.coord, t.id, { action: 'wait', note: '' }).ok, false);
  assert.ok(e.resolveDelay(U.coord, t.id, { action: 'wait', note: 'Telefonát: odešlou zítra' }).ok);
  assert.equal(t.stav, 'Uzavřen'); assert.ok(o.deadlineDoruceni > S.now);
  e.advance(14 * DAY); // další lhůta
  const t2 = S.tasks.filter((x) => x.typ === 'Vyřešit zpoždění zásilky' && x.stav === 'Otevřen')[0]; assert.ok(t2);
  assert.ok(e.resolveDelay(U.coord, t2.id, { action: 'storno' }).ok);
  assert.equal(o.stav, 'Stornována'); assert.equal(S.orders[1].drzitelId, 'H-2'); assert.equal(req.stav, 'Objednána');
});

test('UC-05 A2: zásilka dorazí během otevřeného úkolu zpoždění → úkol se uzavře automaticky', () => {
  const { e, S, U, reader, algo } = setup();
  e.submitRequest(reader(1), algo, 'ok'); const o = S.orders[0]; e.partnerRespond(o.id, 'confirm');
  e.advance(15 * DAY); const t = S.tasks.find((x) => x.typ === 'Vyřešit zpoždění zásilky'); assert.equal(t.stav, 'Otevřen');
  assert.ok(e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku').ok); assert.equal(t.stav, 'Uzavřen');
});

test('AC-17 poškozená zásilka: poznámka povinná, nová objednávka, informace koordinátorovi', () => {
  const { e, S, U, reader, algo } = setup();
  const req = e.submitRequest(reader(1), algo, 'ok').request; const o = S.orders[0]; e.partnerRespond(o.id, 'confirm');
  assert.equal(e.receiveShipment(U.pod, o.kodPruvodky, 'Poškozená', '').ok, false);
  const r = e.receiveShipment(U.pod, o.kodPruvodky, 'Poškozená', 'Roztržený obal');
  assert.ok(r.ok && r.damaged); assert.equal(o.stav, 'Odmítnuta');
  assert.equal(S.orders.length, 2); assert.equal(S.orders[1].drzitelId, 'H-2');
  assert.ok(S.tasks.some((t) => t.typ === 'Poškozená zásilka (informace)'));
  assert.equal(S.loans.length, 0); assert.equal(req.stav, 'Objednána');
});

test('UC-03 A1/A3: neznámý kód, duplicitní sken, oprávnění', () => {
  const { e, S, U, reader, algo } = setup();
  e.submitRequest(reader(1), algo, 'ok'); const o = S.orders[0]; e.partnerRespond(o.id, 'confirm');
  assert.equal(e.receiveShipment(U.pod, 'XYZ', 'V pořádku').ok, false);
  assert.equal(e.receiveShipment(reader(1), o.kodPruvodky, 'V pořádku').ok, false);
  assert.ok(e.receiveShipment(U.pod, S.requests[0].cislo, 'V pořádku').ok, 'ruční zadání čísla žádosti');
  const dup = e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku'); assert.equal(dup.ok, false); assert.equal(S.loans.length, 1);
});

test('AC-19 připomenutí přesně jednou po 7 dnech; AC-22 storno po 30 dnech a vrácení', () => {
  const { e, S, U, reader, algo } = setup();
  const req = e.submitRequest(reader(1), algo, 'ok').request; const o = S.orders[0]; e.partnerRespond(o.id, 'confirm');
  e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku'); const loan = S.loans[0];
  e.advance(6 * DAY); assert.equal(S.notifications.filter((n) => n.typ === 'Připomenutí').length, 0);
  e.advance(DAY); assert.equal(S.notifications.filter((n) => n.typ === 'Připomenutí').length, 1);
  e.advance(10 * DAY); assert.equal(S.notifications.filter((n) => n.typ === 'Připomenutí').length, 1);
  e.advance(12 * DAY); assert.equal(S.tasks.filter((t) => t.typ === 'Stornovat nevyzvednutou výpůjčku').length, 0);
  e.advance(DAY);
  const t = S.tasks.find((x) => x.typ === 'Stornovat nevyzvednutou výpůjčku'); assert.ok(t);
  assert.equal(e.processStorno(U.pult, t.id, 'return').ok, false, 'napřed storno');
  assert.ok(e.processStorno(U.pult, t.id, 'cancel').ok); assert.equal(req.stav, 'Nevyzvednuta');
  assert.ok(e.processStorno(U.pult, t.id, 'return').ok);
  assert.equal(loan.stav, 'Připravena k vrácení'); assert.equal(t.stav, 'Uzavřen');
  assert.ok(S.notifications.some((n) => n.typ === 'Vrácení dokumentu'));
  const m = e.metrics(); assert.equal(m.podilNevyzvednutych, 100);
});

test('UC-06 A1: čtenář se dostaví po vzniku úkolu storna → úkol se zruší', () => {
  const { e, S, U, reader, algo } = setup();
  e.submitRequest(reader(1), algo, 'ok'); const o = S.orders[0]; e.partnerRespond(o.id, 'confirm'); e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku');
  e.advance(31 * DAY); const t = S.tasks.find((x) => x.typ === 'Stornovat nevyzvednutou výpůjčku'); assert.equal(t.stav, 'Otevřen');
  assert.ok(e.issueBook(U.pult, { card: '1001', bookCode: S.loans[0].kodExemplare }).ok);
  assert.equal(t.stav, 'Uzavřen'); assert.equal(e.processStorno(U.pult, t.id, 'cancel').ok, false);
});

test('AC-20 vydání: bez průkazu, prošlý průkaz, špatná kniha, cizí průkaz', () => {
  const { e, S, U, reader, algo } = setup();
  e.submitRequest(reader(1), algo, 'ok'); const o = S.orders[0]; e.partnerRespond(o.id, 'confirm'); e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku');
  const code = S.loans[0].kodExemplare;
  assert.equal(e.issueBook(U.pult, { card: '', bookCode: code }).ok, false);
  assert.equal(e.issueBook(U.pult, { card: '1005', bookCode: code }).ok, false);
  assert.equal(e.issueBook(U.pult, { card: '1002', bookCode: code }).ok, false, 'čtenář bez výpůjčky');
  assert.match(e.issueBook(U.pult, { card: '1001', bookCode: 'EX-999' }).error, /neodpovídá/);
  assert.equal(S.loans[0].stav, 'Připravena');
  assert.equal(e.issueBook(U.pult, { card: '1001', bookCode: code, manualEntry: true }).ok, false, 'ruční zadání bez koordinátora');
  assert.ok(e.issueBook(U.pult, { card: '1001', bookCode: code, manualEntry: true, approvedBy: 'U-KOO' }).ok);
});

test('AC-25 změna prahu 20 → 30 Kč bez zásahu do kódu', () => {
  const { e, S, U, reader, algo } = setup(); S.readers[0].dluhKc = 25;
  assert.equal(e.submitRequest(reader(1), algo, 'ok').request.vysledekTriaze, 'Posoudit ručně');
  assert.equal(e.updateSetting(reader(1), 'prahAutoSchvaleni', 30).ok, false);
  assert.ok(e.updateSetting(U.coord, 'prahAutoSchvaleni', 30).ok);
  assert.equal(e.submitRequest(reader(1), algo, 'ok').request.vysledekTriaze, 'Schválit');
  assert.equal(e.updateSetting(U.coord, 'prahAutoSchvaleni', 'abc').ok, false);
});

test('AC-26 role: čtenář nevidí fronty, podatelna nemůže vydávat knihy', () => {
  const { e, U, reader } = setup();
  assert.equal(e.listTasks(reader(1), 'Koordinátor').length, 0);
  assert.equal(e.issueBook(U.pod, { card: '1001', bookCode: 'x' }).ok, false);
  assert.equal(e.listRequests(reader(1)).length, 0);
});

test('AC-31 NFR-07: katalog nedostupný → 3 opakování po 5 min → úkol, žádost se neztratí', () => {
  const { e, S, reader, algo } = setup(); S.sim.catalogDown = true;
  const req = e.submitRequest(reader(1), algo, 'ok').request;
  assert.equal(req.stav, 'Přijata'); assert.equal(S.pending.length, 1);
  e.advance(5 * M.MIN); assert.equal(S.pending[0].retries, 1);
  e.advance(5 * M.MIN); assert.equal(S.pending[0].retries, 2);
  e.advance(5 * M.MIN);
  assert.equal(S.pending.length, 0); assert.ok(S.tasks.some((t) => t.typ === 'Chyba rozhraní'));
  assert.ok(S.requests.find((r) => r.id === req.id), 'žádost zůstala');
});

test('NFR-07: výpadek se během opakování napraví → proces pokračuje sám', () => {
  const { e, S, reader, algo } = setup(); S.sim.catalogDown = true;
  const req = e.submitRequest(reader(1), algo, 'ok').request;
  e.advance(5 * M.MIN); S.sim.catalogDown = false; e.advance(5 * M.MIN);
  assert.equal(req.stav, 'Objednána'); assert.equal(S.pending.length, 0);
});

test('ST-06: výpadek platební brány → vrácení poplatku se opakuje a nakonec uspěje', () => {
  const { e, S, reader } = setup();
  S.sim.paymentDown = true;
  const req = e.submitRequest(reader(4), { nazev: 'Algoritmy a datové struktury', autor: 'Eva Procházková', isbn: M.ISBN.algo, issn: '', rok: '' }, 'ok').request;
  assert.equal(req.stav, 'Zamítnuta'); assert.equal(S.payments[0].stav, 'Uhrazena');
  S.sim.paymentDown = false; e.advance(5 * M.MIN); assert.equal(S.payments[0].stav, 'Vrácena');
});

test('AC-23/28 audit a platební údaje: každá změna stavu je v auditu, platba neobsahuje údaje o kartě', () => {
  const { e, S, U, reader, algo } = setup();
  e.submitRequest(reader(1), algo, 'ok'); const o = S.orders[0]; e.partnerRespond(o.id, 'confirm'); e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku');
  assert.ok(S.audit.length > 5);
  S.audit.forEach((a) => { assert.ok(a.uzivatel); assert.ok(a.cas); assert.ok(a.akce); });
  assert.ok(S.audit.some((a) => a.akce === 'změna stavu' && a.puvodni === 'Přijata' || a.nova === 'Schválena'));
  const keys = Object.keys(S.payments[0]).join(',');
  assert.ok(!/kart|card|pan|cvv/i.test(keys), 'platba nesmí obsahovat údaje o kartě: ' + keys);
});

test('AC-24 metriky: průběžná doba a podíly', () => {
  const { e, S, U, reader, algo } = setup();
  e.submitRequest(reader(1), algo, 'ok'); const o = S.orders[0]; e.partnerRespond(o.id, 'confirm');
  e.advance(3 * DAY); e.receiveShipment(U.pod, o.kodPruvodky, 'V pořádku'); e.advance(2 * DAY);
  e.issueBook(U.pult, { card: '1001', bookCode: S.loans[0].kodExemplare });
  const m = e.metrics(); assert.equal(m.prumernaDoba, 5); assert.equal(m.podilPotvrzenychDo2Dnu, 100); assert.equal(m.podilUrgenci, 0);
});

test('pracovní dny: addWorkingDays přeskakuje víkend', () => {
  const fri = Date.UTC(2026, 11, 11, 10, 0);
  assert.equal(new Date(M.addWorkingDays(fri, 2)).getUTCDay(), 2);
  assert.equal(new Date(M.addWorkingDays(fri, 1)).getUTCDay(), 1);
});

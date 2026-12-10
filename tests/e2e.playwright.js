// Koncový test přes skutečný prohlížeč (Playwright): node tests/e2e.playwright.js
// Vyžaduje balíček playwright; aplikaci otevírá ze souboru, žádný server není potřeba.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const path = require('path');
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fails = 0;
const check = (name, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + (extra || ''))); if (!cond) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url); await page.evaluate(() => localStorage.clear()); await page.reload();
  const msg = () => page.locator('#msg').innerText();
  const as = async (id) => { await page.selectOption('#user', id); };
  const tab = async (t) => { await page.click('nav button[data-tab="' + t + '"]'); };

  // --- S1 happy path
  await as('R-1'); check('čtenář nevidí záložku Úkoly koordinátora', (await page.locator('nav button[data-tab="ukoly-k"]').count()) === 0);
  await page.click('button[data-act="demo"][data-i="0"]'); await page.click('button[data-act="submit"]');
  check('S1.1 žádost přijata', /byla přijata \(stav: Objednána\)/.test(await msg()), await msg());
  await tab('moje'); check('S1.2 stav v seznamu žádostí = Objednána', /Objednána/.test(await page.locator('#view').innerText()));
  await tab('svet'); await page.click('button[data-act="pconf"]'); check('S1.3 partner potvrdil', /potvrdil/.test(await msg()), await msg());
  await as('U-POD'); await page.click('nav button[data-tab="prijem"]'); await page.click('button[data-act="fillcode"]'); await page.click('button[data-act="receive"]');
  check('S1.4 zásilka převzata, výpůjčka založena', /Zásilka převzata\. Výpůjčka LOAN-1 založena/.test(await msg()), await msg());
  await as('U-PUL'); await page.click('nav button[data-tab="vydani"]'); await page.click('button[data-act="fillbook"]'); await page.click('button[data-act="issue"]');
  check('S1.5 kniha vydána', /Kniha vydána/.test(await msg()), await msg());
  await page.screenshot({ path: path.resolve(__dirname, '..', 'docs', 'screenshot-vydani.png') });
  await as('R-1'); await tab('moje'); check('S1.6 žádost končí ve stavu Vydána', /Vydána/.test(await page.locator('#view').innerText()));

  // --- výjimka: validace a zamítnutí
  await tab('nova'); await page.click('button[data-act="submit"]');
  check('E1 prázdný formulář: chyba u názvu', /Název je povinný/.test(await page.locator('#view').innerText()));
  await as('R-4'); await tab('nova'); await page.click('button[data-act="demo"][data-i="0"]'); await page.click('button[data-act="submit"]');
  await tab('moje'); const t4 = await page.locator('#view').innerText();
  check('E2 dluh 150 Kč: žádost zamítnuta, zpráva o vrácení poplatku', /Zamítnuta/.test(t4) && /Poplatek bude vrácen/.test(t4));

  // --- výjimka: SLA partnera (storno po 2 pracovních dnech a přepnutí na dalšího držitele)
  await as('R-1'); await tab('nova'); await page.click('button[data-act="demo"][data-i="0"]'); await page.click('button[data-act="submit"]');
  await page.click('button[data-time="1d"]'); await page.click('button[data-time="1d"]'); await tab('svet');
  const txt = await page.locator('#view').innerText();
  check('E3 po 2 pracovních dnech bez odpovědi se objednávka přesunula na další knihovnu', /Městská knihovna B/.test(txt), txt.slice(0, 300));

  // --- výjimka: ruční posouzení koordinátorem
  await as('R-3'); await tab('nova'); await page.click('button[data-act="demo"][data-i="1"]'); await page.click('button[data-act="submit"]');
  await as('U-KOO'); await page.click('nav button[data-tab="ukoly-k"]');
  await page.click('button[data-act="reject"]'); check('E4 zamítnutí bez důvodu se nepřijme', /nejméně 10 znaků/.test(await msg()), await msg());
  await page.click('button[data-act="approve"]'); check('E5 schválení koordinátorem', /schválena/.test(await msg()), await msg());

  // --- výpadek rozhraní
  await as('R-1'); await tab('svet'); await page.check('input[data-sim="catalogDown"]');
  await tab('nova'); await page.click('button[data-act="demo"][data-i="1"]'); await page.click('button[data-act="submit"]');
  await tab('svet'); check('E6 výpadek katalogu: krok čeká na opakování', /ST-01/.test(await page.locator('#view').innerText()));
  for (let i = 0; i < 3; i++) await page.click('button[data-time="5m"]');
  await as('U-KOO'); await page.click('nav button[data-tab="ukoly-k"]'); check('E7 po 3 opakováních vznikl úkol Chyba rozhraní', /Chyba rozhraní/.test(await page.locator('#view').innerText()));

  // --- zpoždění zásilky (UC-05, FR-21)
  await page.evaluate(() => localStorage.clear()); await page.reload();
  await as('R-1'); await tab('nova'); await page.click('button[data-act="demo"][data-i="0"]'); await page.click('button[data-act="submit"]');
  await tab('svet'); await page.click('button[data-act="pconf"]');
  for (let i = 0; i < 14; i++) await page.click('button[data-time="1d"]');
  await as('U-KOO'); await page.click('nav button[data-tab="ukoly-k"]');
  check('E8 po 10 pracovních dnech je úkol Vyřešit zpoždění zásilky', /Vyřešit zpoždění zásilky/.test(await page.locator('#view').innerText()));
  await page.click('button[data-act="wait"]'); check('E9 bez zápisu výsledku se řešení nepřijme', /Zapište výsledek/.test(await msg()), await msg());
  await page.fill('textarea[id^="d-"]', 'Telefonát na partnera: odešlou do pátku'); await page.fill('input[type=date]', '2027-01-15'); await page.click('button[data-act="wait"]');
  check('E10 řešení zpoždění uloženo s novým termínem', /Řešení zpoždění uloženo/.test(await msg()), await msg());
  check('žádné chyby v konzoli prohlížeče', errors.length === 0, errors.join(' | '));
  await b.close(); console.log(fails ? fails + ' selhání' : 'Všechny koncové testy prošly'); process.exit(fails ? 1 : 0);
})();

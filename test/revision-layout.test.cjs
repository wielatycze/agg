const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const chrome = [process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].find(file => file && fs.existsSync(file));

for (const width of [390, 1280]) {
  test(`revision names and headings remain readable at ${width}px`, () => {
    assert.ok(chrome, 'Set CHROME_BIN to a Chromium browser to run layout checks.');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agg-layout-'));
    try {
      const fixture = path.join(dir, 'fixture.html');
      const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
      const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
      const config = fs.readFileSync(path.join(root, 'config.js'), 'utf8');
      // Exercise the real renderer without starting network-backed search wiring.
      const renderer = app.slice(0, app.indexOf("document.addEventListener('DOMContentLoaded'"));
      const fixtureHtml = `<!doctype html><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>${css}</style><main id="fixture"></main>
        <script>${config}\n${renderer}\n
        const reports = [];
        for (const source of GENEALOGY_CONFIG.sections[0].sources) {
          const rawRows = [
            { '#': '1', house_id: '23', '№': '23', 'н.п.': 'Миотча', 'имя': 'Александр', 'отчество': 'Константинович', 'фамилия': 'Мицкевич', 'родство': 'сыновья' },
            { '#': '2', house_id: '24', '№': '24', 'н.п.': 'Миотча', 'имя': 'Анна-Мария', 'отчество': 'Александровна', 'фамилия': 'Долгорукова-Вяземская', 'родство': 'дочь' },
          ];
          const rows = applyColumnMap(rawRows, resolveColumnMap(source, GENEALOGY_CONFIG));
          const section = document.createElement('section');
          section.className = 'result-section';
          section.innerHTML = '<div class="source-label">Рэвізская сказка, маёнтак Вяляцічы, 1816 год</div>';
          const wrapper = renderTable(source, rows, [0, 1], new Set([0]), new Map(), GENEALOGY_CONFIG, true, '1');
          section.appendChild(wrapper);
          document.getElementById('fixture').appendChild(section);
          const tables = wrapper.querySelectorAll('table');
          const names = [...wrapper.querySelectorAll('td.cell-nowrap')];
          const cells = [...wrapper.querySelectorAll('td.household-info')];
          const label = section.querySelector('.source-label');
          const relationship = names[0].previousElementSibling;
          const relationshipText = document.createRange();
          relationshipText.selectNodeContents(relationship);
          reports.push({
            tableCount: tables.length,
            nameCount: names.length,
            householdCount: cells.length,
            values: names.map(cell => cell.textContent.replace('→', '').trim()),
            noWrapping: names.every(cell => getComputedStyle(cell).whiteSpace === 'nowrap'),
            noClipping: names.every(cell => cell.scrollWidth <= cell.clientWidth + 1),
            sharedColumns: Math.abs(names[0].getBoundingClientRect().left - names[3].getBoundingClientRect().left) < 1,
            centeredSource: getComputedStyle(label).textAlign === 'center',
            relationshipFits: relationshipText.getClientRects().length === 1 && relationship.scrollWidth <= relationship.clientWidth + 1,
            firstColumnWidth: relationship.getBoundingClientRect().width,
            scrollsLocally: wrapper.scrollWidth > wrapper.clientWidth,
            noPageOverflow: document.documentElement.scrollWidth <= innerWidth,
          });
        }
        const output = parent.document.createElement('pre');
        output.id = 'layout-report';
        output.textContent = JSON.stringify({ width: innerWidth, reports });
        parent.document.body.appendChild(output);
        </script>`;
      // An iframe guarantees the requested viewport even if Chrome enforces a
      // minimum top-level window width on this operating system.
      const srcdoc = fixtureHtml.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
      fs.writeFileSync(fixture, `<!doctype html><body><iframe style="width:${width}px;height:900px;border:0" srcdoc="${srcdoc}"></iframe></body>`);
      const result = spawnSync(chrome, [
        '--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking',
        `--user-data-dir=${path.join(dir, 'profile')}`, `--window-size=${width},900`,
        '--dump-dom', pathToFileURL(fixture).href,
      ], { encoding: 'utf8', timeout: 30000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
      assert.ifError(result.error);
      const match = result.stdout.match(/<pre id="layout-report">(.*?)<\/pre>/s);
      assert.ok(match, result.stderr || 'Browser did not return layout measurements.');
      const report = JSON.parse(match[1]);
      assert.equal(report.width, width);
      for (const measured of report.reports) {
        assert.equal(measured.tableCount, 1, 'Households must share one column layout.');
        assert.equal(measured.nameCount, 6);
        assert.equal(measured.householdCount, 2);
        assert.deepEqual(measured.values, ['Александр', 'Константинович', 'Мицкевич', 'Анна-Мария', 'Александровна', 'Долгорукова-Вяземская']);
        for (const check of ['noWrapping', 'noClipping', 'sharedColumns', 'centeredSource', 'relationshipFits', 'noPageOverflow']) {
          assert.ok(measured[check], `${check} failed at ${report.width}px`);
        }
        if (width < 600) {
          assert.ok(report.width < 600, 'Expected a narrow viewport.');
          assert.ok(measured.scrollsLocally, 'Narrow screens should scroll inside the table.');
          assert.ok(measured.firstColumnWidth < 140, 'The relationship column should be compact.');
        }
      }
    } finally {
      const relative = path.relative(os.tmpdir(), dir);
      assert.ok(relative.startsWith('agg-layout-') && !relative.includes(path.sep));
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
}

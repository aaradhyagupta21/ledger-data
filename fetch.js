// Fetches the Unstop dashboard numbers and saves them to data.json.
// Run by GitHub Actions every 5 minutes. Needs Node 20 (no installs).
const fs = require('fs');

const ORIGIN = 'https://public-bi.unstop.works';
const CARD = '5e039381-561d-479f-9fa6-becd064b78b4';
const START = '2026-11-01';
const END = '2027-01-01'; // the day AFTER the last campaign day (same as your ledger uses)
const IDS = {start: '7fca4910-5ed7-4018-bd78-896c5fe91f77', end: '01f826ea-1f06-4f5d-b84d-24a5d8db464a'};

const add = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const today = new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 10); // Indian date

const HEADERS = {
  accept: 'application/json, text/plain, */*',
  'accept-language': 'en-US,en;q=0.9',
  origin: ORIGIN,
  referer: ORIGIN + '/public/question/' + CARD,
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

async function ask(a, b) {
  const params = [
    {id: IDS.start, type: 'date/single', target: ['variable', ['template-tag', 'Start']], value: a},
    {id: IDS.end, type: 'date/single', target: ['variable', ['template-tag', 'End']], value: b},
  ];
  const url = ORIGIN + '/api/public/card/' + CARD + '/query?parameters=' + encodeURIComponent(JSON.stringify(params));
  const r = await fetch(url, {headers: HEADERS});
  if (!r.ok) throw new Error('Unstop answered ' + r.status + ' for ' + a + ' to ' + b);
  const j = await r.json();
  if (!j || !j.data || !Array.isArray(j.data.rows)) throw new Error('Unexpected answer for ' + a + ' to ' + b);
  return {cols: (j.data.cols || []).map(c => ({name: c.name, base_type: c.base_type})), rows: j.data.rows};
}

(async () => {
  let old = {name: '', ranges: {}};
  try { old = JSON.parse(fs.readFileSync('data.json', 'utf8')); } catch (e) {}
  const ranges = old.ranges || {};
  let name = old.name || '';

  try {
    const r = await fetch(ORIGIN + '/api/public/card/' + CARD, {headers: HEADERS});
    if (r.ok) { const m = await r.json(); if (m && m.name) name = m.name; }
  } catch (e) {}

  const problems = [];

  // the whole campaign, always fresh
  try { ranges[START + '|' + END] = await ask(START, END); }
  catch (e) { problems.push(String(e)); }

  // each day: past days are fetched once, yesterday and today are refreshed every time.
  // One bad day must not stop the others or stop the file from saving.
  const last = today < add(END, -1) ? today : add(END, -1);
  for (let d = START; d <= last; d = add(d, 1)) {
    const k = d + '|' + add(d, 1);
    if (!ranges[k] || d >= add(today, -1)) {
      try { ranges[k] = await ask(d, add(d, 1)); }
      catch (e) { problems.push(String(e)); }
    }
  }

  fs.writeFileSync('data.json', JSON.stringify({name, ranges}));
  console.log('Saved. Days stored:', Object.keys(ranges).length - 1);
  if (problems.length) { console.log('Some days failed and were skipped:'); for (const p of problems) console.log(' -', p); }
})().catch(e => { console.error('Fatal: ' + String(e)); process.exit(1); });

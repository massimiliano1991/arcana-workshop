#!/usr/bin/env node
// world.mjs - play a country of the Still in Power demo from the terminal.
// Node 18+, no packages. The first run downloads the demo's public game files into ./.world/ ; after that it works offline.
//   node world.mjs                      what this is, the commands, the country list
//   node world.mjs ITA                  the opening sheet of a country
//   node world.mjs ITA orders           what you can order
//   node world.mjs ITA "month 3; set tax-vat 25; do aid country=UKR millions=100; month 6"
//   node world.mjs --voice              the keys a "voice" can speak on, the rules of a good voice file, a template
//   node world.mjs --voice FILE.json    check a voice file, then play its country twice (left alone, and with a few orders) and show only where it speaks
//   node world.mjs ITA "month 3; set tax-vat 25" --voice FILE.json    a normal game, with the voice's line under the news
// A voice is one person who lives in a real place of one country, with 8 to 14 short lines. The game shows ONE line at a time,
// under the news, when something happens in that country (a "key", see KEYS below). The same line never comes twice in one game.
import fs from 'node:fs'
import zlib from 'node:zlib'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = process.env.WORLD_DIR || path.join(HERE, '.world')
// Two doors, the same files: the demo's own site, and a release of this repository (some networks cannot reach *.pages.dev).
const DOORS = ['https://arcana-imperii.pages.dev/mondo/pagina/', 'https://github.com/massimiliano1991/arcana-workshop/releases/download/demo/']
const FILES = [['mondo.wasm', true], ['mondo.bin.gz', true], ['monete.js', false], ['numeri.js', false]]
const END = 36
const out = []
const say = (...a) => out.push(a.join(' '))
const flush = () => { process.stdout.write(out.join('\n') + '\n'); out.length = 0 }
const die = (msg) => { say(msg); flush(); process.exit(1) }

// ---------------------------------------------------------------- THE KEYS: when a voice speaks
// One table, so that a web page can copy it as it is. Each key is a small pure function of
//   F      the facts of this month about this country: [{code, en, from, to, me}] (code = the engine's own tag, en = the headline,
//          from/to = country codes, me = this country)
//   now    the numbers now: {rise, jobless, pay} (price rise over a year, share of people out of work, average pay less price rises, January 2027 = 1)
//   ago    the same numbers 12 months ago (null in the first year)
//   start  the same numbers at the start (January 2027)
//   ord    the orders given this month: [{code, dir}] (code = lever code like tax-vat, dir = +1 raised or -1 lowered)
// and gives back the reasons it speaks, as plain sentences ([] = it does not speak). A number key speaks when its condition BECOMES true,
// not every month it stays true. "seen" = in how many of the 199 countries the key came up at least once in 36 months with no orders
// (one run of the real engine); "by order" keys depend on what the player does.
const p0 = (x) => Math.round(x * 100) + '%'
const p1 = (x) => (Math.round(x * 1000) / 10) + '%'
const fact = (code, re, who) => (F) => F.filter(x => x.code === code && (!re || re.test(x.en)) && (!who || who(x))).map(x => x.en)
const lever = (re, dir) => (ord) => ord.filter(o => re.test(o.code) && o.dir === dir).map(o => o.code)
const orderKey = (words, re, dir) => (F, now, ago, start, ord) => { const a = lever(re, dir)(ord), b = lever(re, -dir)(ord); return a.length && !b.length ? [`You ${words}: ${a.join(', ')}.`] : [] }
const KEYS = {
  'disaster': { kind: 'news', seen: 54, says: 'a flood, quake, storm or drought kills people here', f: fact('disastro') },
  'harvest-bad': { kind: 'news', seen: 22, says: 'the harvest is far below normal', f: fact('raccolto', /down/) },
  'harvest-good': { kind: 'news', seen: 38, says: 'a bumper crop, far above normal', f: fact('raccolto', /up/) },
  'new-government': { kind: 'news', seen: 65, says: 'a new head of government takes office, after a vote or not', f: (F) => { const a = [...fact('voto', /government (changes|falls)/)(F), ...fact('potere', /has (died|replaced)/)(F)]; return a.length ? a : fact('governo', /heads the new government/)(F) } },
  'government-stays': { kind: 'news', seen: 78, says: 'the country votes and the government stays', f: fact('voto', /government stays/) },
  'new-minister': { kind: 'news', seen: 113, says: 'the government names a new finance minister', f: fact('governo', /new finance minister/) },
  'tariffs': { kind: 'news', seen: 15, says: 'this country, or one that trades with it, changes its import duties', f: fact('dazio') },
  'street-protests': { kind: 'news', seen: 15, says: 'people take to the streets against the government', f: fact('piazza', null, x => !/sent soldiers/.test(x.en)) },
  'soldiers-in-the-streets': { kind: 'news', seen: 7, says: 'the government sends soldiers against the protesters', f: fact('piazza', /sent soldiers/) },
  'coup': { kind: 'news', seen: 6, says: 'the military takes power', f: fact('golpe', /has taken power/) },
  'war': { kind: 'news', seen: 16, says: 'armed people rise, or the country is struck, or strikes', f: fact('guerra') },
  'peace': { kind: 'news', seen: 18, says: 'a war or a separatist conflict ends', f: fact('pace') },
  'famine': { kind: 'news', seen: 1, says: 'a famine starts and people die of hunger', f: fact('carestia', /starving/) },
  'refugees-arrive': { kind: 'news', seen: 15, says: 'people fleeing a war next door arrive here', f: fact('profughi', null, x => x.from !== x.me) },
  'people-flee': { kind: 'news', seen: 16, says: 'people flee this country because of a war', f: fact('profughi', null, x => x.from === x.me) },
  'economy-shrinks': { kind: 'news', seen: 19, says: 'the economy is much smaller than a year ago', f: fact('crisi', /smaller|collapses|down/) },
  'economy-grows': { kind: 'news', seen: 7, says: 'the economy races ahead, much faster than others', f: fact('corre') },
  'budget-cuts': { kind: 'news', seen: 12, says: 'a finance minister starts cutting the budget', f: fact('stretta') },
  'debt-deal': { kind: 'news', seen: 20, says: 'a deal with the lenders or the IMF on the state debt', f: fact('debito', /signs with its lenders|IMF lends/) },
  'company-closes': { kind: 'news', seen: 7, says: 'a big company closes and its workers lose their jobs', f: fact('impresa') },
  'found-underground': { kind: 'news', seen: 13, says: 'oil, gas or gold is found in the ground', f: fact('trovato', /found/) },
  'help-arrives': { kind: 'news', seen: 13, says: 'other countries send money to this one', f: (F) => [...fact('soccorso', null, x => x.to === x.me && x.from !== x.me)(F), ...fact('aiuto', null, x => x.to === x.me && x.from !== x.me)(F)] },
  'sanctions': { kind: 'news', seen: 11, says: 'other countries put sanctions on this one', f: fact('sanzione', null, x => x.to === x.me && x.from !== x.me) },
  'trade-deal': { kind: 'news', seen: 32, says: 'this country signs a trade deal', f: fact('patto', /trade deal/) },
  'prices-up': { kind: 'number', seen: 35, says: 'prices start rising by more than 10% a year, or by 4% and 2 points faster than a year ago', f: (F, now, ago) => now.rise > 0.10 || (ago && now.rise >= 0.04 && now.rise - ago.rise >= 0.02) ? [`Prices are rising ${p0(now.rise)} a year` + (ago ? `, a year ago it was ${p0(ago.rise)}` : '') + '.'] : [] },
  'prices-calm': { kind: 'number', seen: 62, says: 'the yearly price rise falls by 2 points or more against a year ago and is under 6%', f: (F, now, ago) => ago && now.rise <= ago.rise - 0.02 && now.rise < 0.06 ? [`Prices are rising ${p0(now.rise)} a year, a year ago it was ${p0(ago.rise)}.`] : [] },
  'jobs-lost': { kind: 'number', seen: 107, says: 'unemployment is half a point higher than a year ago', f: (F, now, ago) => ago && now.jobless - ago.jobless >= 0.005 ? [`Out of work: ${p1(now.jobless)} of the people who want a job, a year ago ${p1(ago.jobless)}.`] : [] },
  'jobs-found': { kind: 'number', seen: 28, says: 'unemployment is half a point lower than a year ago', f: (F, now, ago) => ago && ago.jobless - now.jobless >= 0.005 ? [`Out of work: ${p1(now.jobless)} of the people who want a job, a year ago ${p1(ago.jobless)}.`] : [] },
  'pay-up': { kind: 'number', seen: 171, says: 'average pay, after price rises, is 1% above a year ago', f: (F, now, ago) => ago && now.pay / ago.pay >= 1.01 ? [`Pay, after price rises, is ${p0(now.pay / ago.pay - 1)} above a year ago.`] : [] },
  'pay-down': { kind: 'number', seen: 49, says: 'average pay, after price rises, is 1% below a year ago', f: (F, now, ago) => ago && now.pay / ago.pay <= 0.99 ? [`Pay, after price rises, is ${p0(1 - now.pay / ago.pay)} below a year ago.`] : [] },
  'taxes-up': { kind: 'order', seen: null, says: 'you raise any tax', f: orderKey('raised a tax', /^tax-/, 1) },
  'taxes-down': { kind: 'order', seen: null, says: 'you lower any tax', f: orderKey('lowered a tax', /^tax-/, -1) },
  'school-money': { kind: 'order', seen: null, says: 'you give schools more money', f: orderKey('gave schools more money', /^spend-education(-share)?$/, 1) },
  'health-money': { kind: 'order', seen: null, says: 'you give health care more money', f: orderKey('gave health care more money', /^(spend-health(-share)?|health-clinics|health-prevention|health-community)$/, 1) },
  'pensions-cut': { kind: 'order', seen: null, says: 'you cut pensions', f: orderKey('cut pensions', /^spend-pensions(-share)?$/, -1) },
}
// (army-call-up is not here: the game has no lever for a call-up.) Typical country: at least one key speaks in MEDIAN_MONTHS of the 36 months.
const MEDIAN_MONTHS = 5
const KIND_RANK = { order: 0, news: 1, number: 2 }
// A line can come back: six months after she said it, the person returns to it, once. If what made her speak has been put right since,
// she says the "mended" one, if not the "still" one. Keys that are not in this table have no measure of "put right": only "still".
// (An idea of cinnabar, on The Colony.)  then/now = the numbers the month she spoke and today; since = the orders given in between
const RETURN_MONTHS = 6
const MENDED = {
  'prices-up': { says: 'prices rise at least a point slower than when she spoke', f: (then, now) => now.rise <= then.rise - 0.01 },
  'jobs-lost': { says: 'fewer people are out of work than when she spoke', f: (then, now) => now.jobless < then.jobless },
  'pay-down': { says: 'pay buys more than when she spoke', f: (then, now) => now.pay > then.pay },
  'pensions-cut': { says: 'you have raised pensions again', f: (then, now, since) => lever(/^spend-pensions(-share)?$/, 1)(since).length > 0 },
  'taxes-up': { says: 'you have lowered a tax', f: (then, now, since) => lever(/^tax-/, -1)(since).length > 0 },
}

// ---------------------------------------------------------------- download and start
async function fetchFiles() {
  fs.mkdirSync(DIR, { recursive: true })
  const missing = FILES.filter(([f]) => { const p = path.join(DIR, f); return !(fs.existsSync(p) && fs.statSync(p).size > 0) })
  if (!missing.length) return
  console.error('First run: downloading the public demo files (about 16 MB) into the .world folder next to this file ...')
  const why = []
  for (const site of DOORS) { // all the files from one door, so they belong together
    try { await fetch(site + 'numeri.js', { signal: AbortSignal.timeout(10000) }) } // is this door open from here?
    catch (e) { why.push(`${site} does not answer (${e.name === 'TimeoutError' ? 'nothing in 10 seconds' : (e.cause && e.cause.code) || e.message})`); continue }
    let ok = true
    for (const [f, must] of missing) {
      const p = path.join(DIR, f)
      try {
        const r = await fetch(site + f)
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const b = Buffer.from(await r.arrayBuffer())
        fs.writeFileSync(p + '.part', b); fs.renameSync(p + '.part', p)
      } catch (e) { if (must) { why.push(`${site}${f}: ${e.message}`); ok = false; break } }
    }
    if (ok) return
  }
  die('Could not download the demo files.\n  ' + why.join('\n  ') + '\nCheck your internet connection and run the command again.')
}
async function boot() {
  await fetchFiles()
  const e = (await WebAssembly.instantiate(fs.readFileSync(path.join(DIR, 'mondo.wasm')), {})).instance.exports
  const d = zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'mondo.bin.gz')))
  const put = (b) => { const q = e.alloca(b.length); new Uint8Array(e.memory.buffer, q, b.length).set(b); return q }
  e.carica(put(d), d.length)
  const js = () => JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.testo(), e.testo_n())))
  const L = js(), tix = new Map(L.tavole.map((t, i) => [t.id, i]))
  const enc = new TextEncoder()
  const E = {
    e, L,
    val: (p, w = 0) => { const q = e.valori(w, p), n = e.num_n(); return new Float64Array(e.memory.buffer, q, n).slice() },
    leve: (p, w = 0) => { const q = e.leve(w, p), n = e.num_n(); return new Float64Array(e.memory.buffer, q, n).slice() },
    leva: (p, i, v, w = 0) => e.leva(w, p, i, v),
    tav(id, p, arg = '', w = 0) { const b = enc.encode(arg); e.tavola(w, tix.get(id), p, put(b), b.length); return js() },
    gesto(p, n, a = {}, w = 0) { const b = enc.encode([n, ...Object.entries(a).filter(x => x[1] != null && x[1] !== '').map(x => x.join('='))].join('\t')); e.gesto(w, p, put(b), b.length); return js() },
    passa: (n, w = 0) => e.passa(w, n), mese: (w = 0) => e.mese(w), caduto: (p, w = 0) => e.caduto(w, p),
    twin: (f) => { const w = e.copia(0); try { return f(w) } finally { e.libera(w) } },
  }
  return E
}

// ---------------------------------------------------------------- names, money, numbers
const SHORT = { BHS: 'Bahamas', BRN: 'Brunei', CIV: 'Ivory Coast', EGY: 'Egypt', GMB: 'Gambia', HKG: 'Hong Kong', IRN: 'Iran', KGZ: 'Kyrgyzstan', KOR: 'South Korea', LAO: 'Laos', LCA: 'Saint Lucia', KNA: 'Saint Kitts and Nevis', VCT: 'Saint Vincent and the Grenadines', MAC: 'Macao', PRI: 'Puerto Rico', PRK: 'North Korea', PSE: 'Palestine', RUS: 'Russia', SOM: 'Somalia', SVK: 'Slovakia', SYR: 'Syria', VEN: 'Venezuela', YEM: 'Yemen', COD: 'DR Congo', COG: 'Congo', FSM: 'Micronesia', NRU: 'Nauru', VNM: 'Vietnam', TUR: 'Turkey', CPV: 'Cape Verde', TLS: 'East Timor', MKD: 'North Macedonia' }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const date = (m) => MONTHS[((m % 12) + 12) % 12] + ' ' + (2027 + Math.floor(m / 12))
const bi = (s) => { const q = String(s).split('|'); return q.length > 1 ? q[1] : q[0] }
const trunc = (t, n) => t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, '') + '...'
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const sym = { EUR: '€', GBP: '£', JPY: '¥', INR: '₹', KRW: '₩', RUB: '₽', TRY: '₺', ILS: '₪', NGN: '₦', UAH: '₴', PHP: '₱', VND: '₫', USD: '$' }

const grp = (x) => Math.round(x).toLocaleString('en-US')
function scaled(x) { // 58750000 -> "58.8 million"
  const a = Math.abs(x), s = x < 0 ? '-' : ''
  const f = (n) => (n >= 100 ? Math.round(n).toString() : n >= 10 ? n.toFixed(1) : n.toFixed(2))
  if (a >= 999.5e12) return s + f(a / 1e15) + ' quadrillion'
  if (a >= 999.5e9) return s + f(a / 1e12) + ' trillion'
  if (a >= 999.5e6) return s + f(a / 1e9) + ' billion'
  if (a >= 999.5e3) return s + f(a / 1e6) + ' million'
  if (a >= 1000) return s + grp(a)
  if (a === 0) return '0'
  if (a < 1000 && Number.isInteger(a)) return s + a
  return s + (a >= 100 ? Math.round(a).toString() : a >= 10 ? a.toFixed(1) : a >= 1 ? a.toFixed(2) : a >= 0.01 ? a.toFixed(3) : a.toExponential(1))
}
const pct = (f) => { const p = f * 100, a = Math.abs(p); if (a >= 1e4) return 'x' + (a / 100).toFixed(0); return (a >= 100 ? p.toFixed(0) : a >= 10 ? p.toFixed(1) : a >= 1 ? p.toFixed(1) : p.toFixed(2)).replace(/\.0+$/, '') + '%' }

class Ctx {
  constructor(E) {
    this.E = E; this.N = E.L.nodi; this.ix = new Map(this.N.map((n, i) => [n.id, i]))
    this.P = E.L.paesi; this.pi = new Map(this.P.map((p, i) => [p.id, i]))
    this.names = {}; for (const p of this.P) this.names[p.id] = SHORT[p.id] || p.en.split(',')[0].replace(/^Viet Nam$/, 'Vietnam')
    this.fix = this.P.map(p => [p.en, this.names[p.id]]).filter(x => x[0] !== x[1]).concat([['Turkiye', 'Turkey'], ['Viet Nam', 'Vietnam'], ['Naoero', 'Nauru'], ['Indipendenti', 'Independents']]).sort((a, b) => b[0].length - a[0].length)
    this.cambio = this.ix.get('cambio.vero')
    try {
      const mo = fs.readFileSync(path.join(DIR, 'monete.js'), 'utf8'), nu = fs.readFileSync(path.join(DIR, 'numeri.js'), 'utf8')
      this.CAMBI = Object.fromEntries([...mo.match(/(?:R|CAMBI)=\{([^}]*)\}/)[1].matchAll(/(\w+):(-?[\d.eE+-]+)/g)].map(m => [m[1], +m[2]]))
      this.MON = Object.fromEntries(nu.match(/["'`](AFG:AFN [^"'`]*)["'`]/)[1].split(' ').map(x => x.split(':')))
    } catch { this.CAMBI = {}; this.MON = {} }
  }
  nm(i) { return this.names[this.P[i].id] }
  clean(s) { let t = String(s); for (const [a, b] of this.fix) if (t.includes(a)) t = t.split(a).join(b); return t }
  setCountry(p) {
    const id = this.P[p].id, c = this.MON[id], r = this.CAMBI[id]
    this.cur = c && r && c !== 'USD' ? { c, r, s: sym[c] || '' } : null
  }
  // the node's real size: flows are per month in the engine, shown per year
  real(n, v, e) { let x = v; if (n.tipo === 'flusso') x *= 12; if (n.u === '$') x *= 1e6 * e; else if (n.u === 'US$' || n.u === 'US$c') x *= 1e6; else if (n.u === '$1') x *= e; else if (n.u === 'volume') x *= 1e6; return x }
  money(x, local) {
    let c = '$', suf = ''
    if (local && this.cur) { x *= this.cur.r; if (this.cur.s) c = this.cur.s; else { c = ''; suf = ' ' + this.cur.c } }
    const s = scaled(Math.abs(x)); return (x < 0 ? '-' : '') + c + s + suf
  }
  // one number, as a player reads it
  fmt(i, v, e = 1) {
    const n = this.N[i]; if (v == null || !isFinite(v)) return 'n/a'
    const x = this.real(n, v, e), u = n.u
    if (u === '$' || u === '$1' || u === 'US$c') return this.money(x, true)
    if (u === 'US$' || u === 'US$1') return this.money(x, false)
    if (u === '%') return pct(x)
    if (u === 'anni') return x.toFixed(1) + ' years'
    if (u === 'mesi') { const t = x.toFixed(1).replace(/\.0$/, ''); return t + (t === '1' ? ' month' : ' months') }
    if (u === 't') return Math.abs(x) >= 1e4 ? scaled(x) + ' tonnes' : scaled(x) + ' t'
    if (u === 'MWh') return Math.abs(x) >= 1e6 ? scaled(x / 1e6) + ' TWh' : Math.abs(x) >= 1e3 ? scaled(x / 1e3) + ' GWh' : scaled(x) + ' MWh'
    if (u === 'volte') return Math.round(x * 100) + '%'
    if (u === 'per mille persone') return scaled(x) + ' per 1,000 people'
    if (u === 'per mille nati') return scaled(x) + ' per 1,000 births'
    if (u === 'persone' || u === 'gente') return scaled(Math.abs(x) >= 1 ? Math.round(x) : x)
    if (u === 'si_no') return x > 0.5 ? 'yes' : 'no'
    if (u === 'punti') return x.toFixed(0) + ' points'
    return scaled(x)
  }
  eOf(v) { return this.cambio !== undefined && isFinite(v[this.cambio]) ? v[this.cambio] : 1 }
  label(i) { // a readable name for any node
    const n = this.N[i], par = this.ix.get(n.id.split('.').slice(0, -1).join('.'))
    return n.en.length <= 14 && par !== undefined && this.N[par].en !== n.en ? this.N[par].en + ': ' + n.en.toLowerCase() : n.en
  }
}

// ---------------------------------------------------------------- the opening sheet
const SHEET = [
  ['People', [
    ['gente', 'Population'], ['gente.vita', 'Life expectancy'], ['gente.figli_per_donna', 'Children per woman'], 
    ['gente.citta', 'Living in cities'], ['lavoro.occupati', 'People at work'], ['lavoro.senza', 'Unemployment'], ['salute.bimbi', 'Babies dying before age one'], ['salute.denutriti', 'Undernourished'],
    ['salute.medici_mille', 'Doctors'], ['salute.acqua', 'Safe water at home'], ['scuola.impara', 'Learning score of pupils']]],
  ['Economy', [
    ['pil', 'What the country makes in a year (GDP)'], ['pil.testa', 'GDP per person, a year'], ['crescita', 'Growth over a year'], ['inflazione', 'Price rise over a year'], ['lavoro.paga', 'Average pay, a year'],
    ['commercio.esportazioni', 'Sold abroad, a year'], ['commercio.importazioni', 'Bought abroad, a year'], ['commercio.saldo', 'Sales less purchases, a year'], ['moneta.cambio', 'Value of the money, against the start'], ['moneta.tasso', 'Interest rate']]],
  ['Money of the state', [
    ['bilancio.entrate_pil', 'Revenue'], ['bilancio.uscite_pil', 'Spending'], ['bilancio.saldo_pil', 'Surplus (+) or deficit (-)'], ['debito.pil', 'Public debt'], ['debito.interessi_entrate', 'Share of revenue spent on interest'],
    ['debito.premio', 'Extra interest lenders ask (risk premium)'], ['bilancio.cassa', 'Cash in the treasury'], ['bilancio.mesi', 'Months of spending the cash covers'], ['moneta.riserve', 'Foreign reserves'], ['moneta.mesi_import', 'Months of imports the reserves cover']]],
  ['Food and energy', [
    ['beni.cereali.volume', 'Cereals grown, a year'], ['beni.elettricita.volume', 'Electricity made, a year'], 
    ['clima.co2', 'CO2 emitted, a year'], ['clima.co2_testa', 'CO2 per person, a year']]],
  ['Army', [
    ['forze.uomini', 'Soldiers'], ['forze.testate', 'Nuclear warheads'], ['forze.mezzi', 'Value of the equipment'], ['forze.peso', 'Strength, against the strongest army'],
    ['forze.rischio', 'Chance of being attacked within a year'], ['forze.ribelli', 'Armed rebels in the country'], ['forze.morti', 'War deaths, a year']]],
  ['Power', [
    ['potere.consenso', 'People who back the government'], ['potere.sostegno', 'Power behind the government'], ['potere.seggi', 'Seats of the majority, allies included'], ['potere.manca', 'Months to the next election'],
    ['potere.golpe', 'Chance someone tries a coup within a year'], ['potere.piazza', 'People in the streets against the government'], ['potere.paura', 'People afraid to speak'], ['potere.rischio', 'Chance of a fall outside the rules, a year']]],
]
const SHEETIDS = SHEET.flatMap(g => g[1].map(x => x[0]))
// Where the money belongs to somebody else, or to a union, the country doesn't set its own interest rate. The sheet says whose it is.
const RATE_OF = {}
for (const [who, ids] of [
  ['set by the US Federal Reserve: the country uses the US dollar', 'ECU SLV PAN MHL FSM PLW TLS PRI'], ['set by the Reserve Bank of Australia: the country uses its dollar', 'KIR NRU TUV'],
  ['set by the European Central Bank: the country uses the euro', 'AUT BEL BGR CYP DEU ESP EST FIN FRA GRC HRV IRL ITA LTU LUX LVA MLT NLD PRT SVK SVN AND MCO SMR MNE XKX'],
  ['set by the Swiss National Bank: the country uses the franc', 'LIE'], ['set by the Bank of Israel: the territory uses the shekel', 'PSE'],
  ['set by the Central Bank of West African States, for eight countries', 'BEN BFA CIV GNB MLI NER SEN TGO'], ['set by the Bank of Central African States, for six countries', 'CMR CAF TCD COG GNQ GAB'],
  ['set by the Eastern Caribbean Central Bank, for its whole union', 'ATG DMA GRD KNA LCA VCT']]) for (const x of ids.split(' ')) RATE_OF[x] = who

// ---------------------------------------------------------------- countries and "did you mean"
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m
  let r = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) { let pr = r[0]; r[0] = i; for (let j = 1; j <= n; j++) { const t = r[j]; r[j] = Math.min(r[j] + 1, r[j - 1] + 1, pr + (a[i - 1] === b[j - 1] ? 0 : 1)); pr = t } }
  return r[n]
}
function near(word, items, k = 3) { // items: [[key, label]]
  const w = word.toLowerCase()
  return items.map(([key, label]) => { const kk = key.toLowerCase(), ll = (label || '').toLowerCase(); let s = Math.min(lev(w, kk), lev(w, ll) * 0.8)
    if (w.length >= 2 && (kk.includes(w) || ll.includes(w))) s = Math.min(s, 0.5); return [s, key, label] })
    .filter(x => x[0] <= Math.max(2, w.length / 3)).sort((a, b) => a[0] - b[0]).slice(0, k)
}
function findCountry(C, word) {
  const w = String(word || '').trim(); if (!w) return null
  const up = w.toUpperCase(); if (C.pi.has(up)) return C.pi.get(up)
  const lo = w.toLowerCase(); const hit = C.P.findIndex(p => C.names[p.id].toLowerCase() === lo || p.en.toLowerCase() === lo)
  return hit >= 0 ? hit : null
}
function noCountry(C, word) {
  const sg = near(word, C.P.map(p => [p.id, C.names[p.id]]))
  return `There is no country "${word}" in this game (it has 199 real countries).` + (sg.length ? ' Did you mean ' + sg.map(x => `${x[1]} (${x[2]})`).join(', ') + '?' : '') + ' Run "node world.mjs" with no arguments for the full list.'
}

// ---------------------------------------------------------------- the opening sheet
const C1 = s => s && s[0].toUpperCase() + s.slice(1)
const forma = (E, p) => { const f = E.tav('potere.forma', p)[0]; return f && /^\d{8}$/.test(f[1]) ? f : null } // an engine without this table answers with another one
function govType(E, p) { // the engine names it, from the country's eight rules
  const f = forma(E, p)
  return f ? C1(bi(f[0])) : oldGovType(E, p)
}
// Spare reading for the public demo of 11 December, whose engine has no `potere.forma`: it goes away with the new demo (17 December).
function oldGovType(E, p) {
  const t = E.tav('potere.regole', p).map(r => String(r[1]).split('|')[0])
  if (t.length < 4) return 'Unknown form of government'
  const [c, , f, r] = t, id = E.L.paesi[p].id
  return /^il popolo/.test(c) ? (/parlamento/.test(r) ? 'Semi-presidential republic' : 'Presidential republic')
    : /^il parl/.test(c) ? 'Parliamentary republic'
    : /reale/.test(c) ? (/parlamento/.test(r) ? 'Parliamentary monarchy' : /^il capo/.test(f) ? 'Absolute monarchy' : 'Monarchy')
    : /partito/.test(c) ? 'One-party state' : /clero/.test(c) ? 'Ruled by the clergy' : /^(HTI|LBY|SYR|YEM)$/.test(id) ? 'Unelected government' : 'Military rule'
}
function sheet(E, C, p) {
  C.setCountry(p)
  const v = E.val(p), e = C.eOf(v), id = C.P[p].id, mon = E.mese()
  say(`${C.nm(p).toUpperCase()} (${id}) - opening sheet, ${date(mon)} (month ${mon} of ${END})`)
  say(C.cur ? `Money is shown in ${C.cur.s ? C.cur.c + ' (' + C.cur.s + ')' : C.cur.c}. Amounts marked $ are US dollars.` : 'Money is shown in US dollars ($).')
  say('')
  say('HOW IT IS RUN: ' + govType(E, p))
  let rules = E.tav('potere.regole', p).map(r => `${bi(r[0])}: ${bi(r[1])}`)
  if (!forma(E, p) && govType(E, p) === 'Parliamentary monarchy') rules = ['head of state: the royal family, for life', 'who picks the head of government: parliament', ...rules.slice(2)] // same spare reading; found by V2 Agent on Tuvalu
  if (rules.length) say('  ' + rules.join('; '))
  const cab = E.tav('gabinetto', p)
  for (const r of cab.slice(0, 2)) say(`  ${bi(r[0])}: ${r[1]} (${bi(r[2])}, age ${r[3]})`)
  if (!cab.length) say('  No named ministers.')
  const parl = E.tav('parlamento', p)
  if (parl.length) { say('  Parties in parliament:'); for (const r of parl.slice(0, 4)) { const sh = bi(r[0]).replace(/Indipendenti/g, 'Independents'), lo = trunc(C.clean(bi(r[1])), 52); say(`    ${sh === lo ? sh : sh + ' - ' + lo}: ${pct(r[3])} of seats, ${bi(r[5])}`) } }
  else if (/parlamento/.test(E.tav('potere.regole', p).filter(r => /leggi/.test(String(r[0]))).map(r => r[1]).join())) say('  Parliament: it makes the laws, but who holds its seats is not in the game yet.')
  else say('  No parliament that makes the laws.')
  const grs = E.tav('potere.gruppi', p).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 5)
  if (grs.length) { say('GROUPS THAT MATTER (share of the power, how many back the government):'); for (const r of grs) say(`  ${cap(bi(r[0]))}: ${pct(r[1])} of the power, ${pct(r[2])} loyal`) }
  say('NEIGHBOURS, PARTNERS AND WARS')
  const partners = E.tav('partner', p).map(r => [r[0], r[1] + r[2]]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(r => C.nm(r[0]))
  if (partners.length) say('  Biggest trade partners: ' + partners.join(', '))
  const wars = E.tav('forze.guerre', p, 'mondo').filter(r => r[0] === p || r[1] === p)
  if (wars.length) for (const r of wars) say(`  At war ${r[0] === p ? 'with' : 'against'} ${C.nm(r[0] === p ? r[1] : r[0])} since ${r[3]}: ${bi(r[2])}, ${grp(r[6])} dead so far`)
  else say('  At war with: no other country.')
  const reb = E.tav('forze.ribelli', p).slice(0, 2)
  const dead = 12 * v[C.ix.get('forze.morti')] // the node counts a month; a thousand dead a year is where the Uppsala Conflict Data Program starts saying "war". Found by V2 Agent on Sudan
  if (!wars.length && reb.length && dead >= 25) say(`  At home: ${dead >= 1000 ? 'a civil war' : 'an armed conflict'}, ${grp(dead)} dead in a year`)
  for (const r of reb) say(`  Rebels: ${cap(C.clean(bi(r[1])))} (${grp(r[3])} fighters, against ${bi(r[2])})`)
  const pacts = E.tav('patti', p).filter(r => String(r[6]).split(',').includes(id))
  const def = pacts.filter(r => r[2] === 'difesa').map(r => bi(r[1]))
  if (def.length) say('  Defence pacts: ' + def.slice(0, 3).join('; ') + (def.length > 3 ? ` (and ${def.length - 3} more)` : ''))
  const sa = E.tav('sanzioni', p)
  const blocs = [...new Set(sa.filter(r => r[1] === id && r[6]).map(r => r[6] === 'ONU' ? 'the UN' : r[6] === 'UE' ? 'the EU' : r[6]))]
  const on = [...new Set(sa.filter(r => r[1] === id && !r[6]).map(r => r[0]))], by = [...new Set(sa.filter(r => r[0] === id && !r[6]).map(r => r[1]))]
  const nmx = (x) => C.names[x] || x
  if (on.length || blocs.length) say('  Under sanctions from: ' + [...blocs, ...on.slice(0, 6).map(nmx)].join(', ') + (on.length > 6 ? ` and ${on.length - 6} more countries` : ''))
  if (by.length) say('  Sanctioning: ' + by.slice(0, 6).map(nmx).join(', ') + (by.length > 6 ? ` and ${by.length - 6} more` : ''))
  for (const [g, rows] of SHEET) {
    say(g.toUpperCase() + (g === 'People' && mon === 0 ? ', on 1 January 2027 (a census or a yearbook will be a year or two older)' : ''))
    for (const [nid, lab] of rows) {
      const i = C.ix.get(nid); if (i === undefined || !isFinite(v[i])) continue
      if (nid === 'forze.testate' && !(v[i] >= 1)) continue
      if (nid === 'moneta.tasso' && !isFinite(v[i])) continue
      if (nid === 'potere.seggi' && !parl.length) continue // no seats to count where there is no parliament, or where the game doesn't know who sits in it
      let s = C.fmt(i, v[i], e)
      if (/^(bilancio\.(entrate|uscite|saldo)_pil|debito\.pil)$/.test(nid)) s += ' of GDP'
      if (nid === 'potere.manca') s = v[i] > 0 ? s : 'no election is due'
      if (nid === 'moneta.tasso') s += RATE_OF[id] ? ` (${RATE_OF[id]})` : ' (set by its own central bank)'
      say('  ' + lab.padEnd(54) + s)
    }
  }
  say('')
  say(`Next: node world.mjs ${id} orders    (what you can order)`)
}

// ---------------------------------------------------------------- levers: readable names and codes
const WORD = Object.fromEntries(`moneta:money tasso:rate da_sola:independent obiettivo:target ancora:peg guida:steer svaluta:devalue comune:shared oro:gold vendi:sell compra:buy gente:people visti:visas uscita:exit richiamo:recall documenti:papers sostegno:support consultori:clinics scuola:school posti:places medicina:medicine infermieristica:nursing ingegneria:engineering scienze:science informatica:computing agraria:agriculture educazione:teaching economia_diritto:law-economics altro:other obbligo:compulsory alunni_per_insegnante:pupils-per-teacher borse:scholarships salute:health vaccini:vaccines zanzariere:bednets malaria_curati:malaria-treated fame:hunger entrano:let-in rubati:stolen comunita:community ambulatori:clinics prevenzione:prevention tasse:tax iva:vat accise:excises redditi:income imprese:corporate dogane:customs esportazioni:exports contributi:contributions patrimonio:property risorse:resources tariffe:fees altre:other estrazione:extraction turisti:tourists banche:banks patrimoniale:wealth casa:home ricchi:rich spesa:spend sanita:health persone:staff poca:low media:mid alta:high acquisti:purchases cantieri:works soldi:cash poveri:poor medi:mid laureati:graduates padroni:owners farmaci:drugs strumenti:instruments negozi:shops professioni:services cibo:food elettricita:electricity trasporti:transport chimica:chemicals costruzioni:construction veicoli:vehicles elettronica:electronics elettrici:electrical mobili:furniture software:software istruzione:education carta:paper difesa:defence armi:arms carburanti:fuels aerei:aircraft vestiti:clothes navi:ships macchine:machinery polizia:police telecom:telecoms giustizia:justice acqua:water amministrazione:administration turismo:tourism finanza:finance esteri:foreign case:housing pensioni:pensions sussidi:benefits agricoltura:farming cereali:cereals fertilizzanti:fertiliser ferramenta:hardware strade:roads pietra:stone cemento:cement energia:energy industria:industry ricerca:research cultura:culture ambiente:environment dazio:duty accisa:excise ortaggi:vegetables oleose:oilseeds caffe:coffee fibre:fibres bestiame:livestock pesce:fish legname:timber greggio:crude gas:gas carbone:coal ferro:iron bauxite:bauxite rame:copper nichel:nickel zinco:zinc stagno:tin cobalto:cobalt litio:lithium coltan:coltan tungsteno:tungsten manganese:manganese terre_rare:rare-earths uranio:uranium diamanti:diamonds argento:silver fosfati:phosphates bevande:drinks tessuti:textiles acciaio:steel metalli:metals batterie:batteries chip:chips quota:share mense:canteens bilancio:budget ministro:minister debito:debt limite:limit fuori:abroad durata:maturity fermo:stop fmi:imf multilaterali:dev-banks stati:states obbligazioni:bonds banche_estere:foreign-banks banca_centrale:central-bank famiglie:savers smetti:default offri:offer firma:sign stampa:print cause:lawsuits fondo:fund tratta:negotiate sottosuolo:underground cerca:explore cerca_bene:explore-for chi:who apri:open apri_corrente:open-with-power fiumi:rivers trattiene:dams luoghi:places dove:where spinta:push cielo:airspace transito:transit vieta:bar lascia:allow pedaggio:toll porti:ports potere:power servizi:secret-service ufficiali:officers partito:party voti:votes brogli:rigging premio:bonus alleati:allies risposta:response aspetta:wait reprimi:crackdown regola:rule capo:leader leggi:laws governo:government giudici:judges esercito:army partiti:parties forma:form strada:road legge:law referendum:referendum decreto:decree forza:force tecnica:tech cervelli:brains licenze:licences tutte:all campo:field ia:ai microelettronica:microelectronics telecomunicazioni:telecom robotica:robotics biotecnologie:biotech nanotecnologie:nanotech materiali:materials nucleare:nuclear aerospazio:aerospace meccanica:mechanics miniere:mining organizzazione:organisation nuovi:new clima:climate tassa:tax norme:rules allarme:warnings soccorsi:rescue crescita:growth pulizia:cleanup zone:zones tribunali:courts tecnici:technocrats forze:forces scudo:shield ombra:shadow lotta:fight retate:raids consegna:delivery cura:treatment legale:legal cocaina:cocaine oppiacei:opiates sintetiche:synthetics cannabis:cannabis affare:deal ruba:steal regala:give controlli:checks segreto:secret`.split(/\s+/).map(x => x.split(':')))
const MIN = { sanita: 'Health', istruzione: 'Education', difesa: 'Defence', polizia: 'Police', giustizia: 'Justice', amministrazione: 'Administration', esteri: 'Foreign affairs', pensioni: 'Pensions', sussidi: 'Benefits', agricoltura: 'Farming', strade: 'Roads and transport', energia: 'Energy', acqua: 'Water', case: 'Housing', industria: 'Industry', ricerca: 'Research', cultura: 'Culture', ambiente: 'Environment' }
const KIND = { persone: 'staff hired', paga: 'pay of staff', soldi: 'cash handed out', acquisti: 'purchases', cantieri: 'building works' }
const SUB = { poca: 'low-skilled', media: 'mid-skilled', alta: 'high-skilled', poveri: 'the less educated', medi: 'secondary-educated', laureati: 'graduates', padroni: 'owners' }
const APPROVE = { governo: 'you decide', parlamento: 'Parliament must agree', banca_centrale: 'the central bank must agree', estero: 'the other side must agree' }
const UNIT = { anni: 'years', mesi: 'months', persone: 'people', alunni: 'pupils', centesimi: 'cents', 'per mille persone': 'per 1,000 people', "$ l'anno": 'million a year', 'US$1': 'US$' }

function buildLevers(E, C) {
  const used = new Set(), N = C.N, beni = new Map(E.L.beni.map(b => [b.id, b.en]))
  return E.L.leve.map((l, i) => {
    const s = l.id.split('.'); let code = s.map(x => WORD[x] ?? x).join('-')
    for (let k = 2; used.has(code); k++) code = code.replace(/-\d+$/, '') + '-' + k
    used.add(code)
    let name = l.en; const nodeEn = N[C.ix.get(l.nodo)]?.en
    if (s[0] === 'spesa' && MIN[s[1]]) {
      if (s.length === 2) name = `${MIN[s[1]]}: priority (x1 = the minister's own plan)`
      else if (s[2] === 'quota') name = `${MIN[s[1]]}: share of the state's spending`
      else if (KIND[s[2]]) name = `${MIN[s[1]]}: ${KIND[s[2]]}` + (s[3] ? ` (${SUB[s[3]] || (beni.get(s[3]) || s[3]).toLowerCase()})` : '')
    } else if (s[0] === 'dazio' || s[0] === 'accisa') name = (s[0] === 'dazio' ? 'Import duty on ' : 'Excise on ') + (beni.get(s[1]) || WORD[s[1]] || s[1]).toLowerCase()
    else if (['How much you want', 'How many you want', 'How much you give', 'What you pay them'].includes(l.en) && nodeEn) name = l.en + ': ' + nodeEn
    const hidden = l.tipo === 'azione' || l.tipo === 'scelta' || /^potere\.(regola|forma|strada|risposta)/.test(l.id) || /^debito\.(fondo|smetti|stampa)/.test(l.id)
    const headline = !hidden && !/^(dazio|accisa|tecnica)\b/.test(l.id) && !(s[0] === 'spesa' && s.length > 3) && !(s[0] === 'spesa' && s.length === 3 && s[2] !== 'quota') && !/^scuola\.posti\./.test(l.id) && !/^debito\.(fermo|offri|firma|cause)/.test(l.id) && !(s[0] === 'spesa' && s[2] === 'acquisti')
    return { ...l, i, code, name, hidden, headline }
  })
}
const col = (t, n) => t.length >= n ? t + '  ' : t.padEnd(n)
const SHOWV = (l, x) => {
  if (!isFinite(x)) return 'n/a'
  if (l.tipo === 'si_no') return x > 0.5 ? 'yes' : 'no'
  if (l.u === '%') return pct(x)
  if (l.u === 'volte' || l.u === 'indice') return 'x' + +x.toFixed(2)
  return +x.toFixed(3) + (UNIT[l.u] ? ' ' + UNIT[l.u] : l.u && !/^(luogo|bene|paese|numero)$/.test(l.u) ? ' ' + l.u : '')
}
function parseVal(l, s) { // text -> engine value, or {err}
  const t = String(s).trim().toLowerCase()
  if (l.tipo === 'si_no') { if (/^(yes|y|on|true|1)$/.test(t)) return { v: 1 }; if (/^(no|n|off|false|0)$/.test(t)) return { v: 0 }; return { err: 'wants yes or no' } }
  const m = t.match(/^x?\s*(-?[\d.]+)\s*(%|x)?$/)
  if (!m || isNaN(+m[1])) return { err: 'wants a number' + (l.u === '%' ? ' (like 25 or 25%)' : '') }
  let v = +m[1]
  if (l.u === '%') v /= 100
  else if ((l.u === 'volte' || l.u === 'indice') && m[2] === '%') v /= 100
  return { v }
}
function range(l) {
  const a = SHOWV(l, l.min), b = SHOWV(l, l.max), ma = a.match(/^(x?-?[\d.]+)(.*)$/), mb = b.match(/^(x?-?[\d.]+)(.*)$/)
  return ma && mb && ma[2] === mb[2] ? `${ma[1]} to ${b}` : `${a} to ${b}`
}

// ---------------------------------------------------------------- gestures (things you do, not dials you turn)
const M = (o) => (v) => o[String(v).toLowerCase()]
const CHAN = { all: 'tutto', arms: 'armi', oil: 'petrolio', banks: 'banche', tech: 'tecnologia', leaders: 'persone' }
const GEST = {
  aid: { eng: 'aiuta', does: 'give money every year to another country', a: [['country', 'paese', 'C'], ['millions', 'milioni', 'N', 'million dollars a year'], ['years', 'anni', 'N', 'how many years', 5]], ex: 'aid country=UKR millions=100 years=5' },
  tariff: { eng: 'dazio_contro', does: 'put a tariff on everything bought from a country', a: [['country', 'contro', 'C'], ['percent', 'x', 'P', 'tariff, in percent']], ex: 'tariff country=CHN percent=10' },
  sanction: { eng: 'sanziona', does: 'sanction a country', a: [['country', 'paese', 'C'], ['channel', 'canale', 'E', 'one of: ' + Object.keys(CHAN).join(', '), 'all', CHAN]], ex: 'sanction country=RUS channel=arms' },
  'lift-sanctions': { eng: 'togli', does: 'lift your sanctions on a country', a: [['country', 'paese', 'C']], ex: 'lift-sanctions country=RUS' },
  lend: { eng: 'debito.presta', does: 'lend money to another state', a: [['country', 'a', 'C'], ['billions', 'miliardi', 'N', 'billion dollars'], ['rate', 'tasso', 'N', 'interest, percent a year', 3], ['years', 'anni', 'N', 'years to repay', 15]], ex: 'lend country=UKR billions=1 rate=3 years=15' },
  'stop-transit': { eng: 'chiudi', does: 'close your land and ports to a country\'s trade and travel', a: [['country', 'paese', 'C']], ex: 'stop-transit country=RUS' },
  'open-transit': { eng: 'apri', does: 'open again what you closed', a: [['country', 'paese', 'C']], ex: 'open-transit country=RUS', pre: 'stop-transit country=RUS' },
  propose: { eng: 'proponi', does: 'offer a deal to another country (it may say no)', a: [['type', 'tipo', 'E', 'one of: trade, customs, politics, defence', null, { trade: 'commercio', customs: 'dogana', politics: 'politica', defence: 'difesa' }], ['country', 'paese', 'C']], ex: 'propose type=politics country=MEX' },
  'send-troops': { eng: 'manda', does: 'send soldiers to fight beside a country', a: [['country', 'paese', 'C'], ['men', 'uomini', 'N', 'number of soldiers']], ex: 'send-troops country=UKR men=500' },
  'recall-troops': { eng: 'rientra', does: 'bring your soldiers home from a country', a: [['country', 'paese', 'C']], ex: 'recall-troops country=UKR', pre: 'send-troops country=UKR men=500' },
  war: { eng: 'attacca', does: 'attack a country', a: [['country', 'paese', 'C'], ['aim', 'scopo', 'E', 'one of: land, government, punish', 'land', { land: 'territorio', government: 'governo', punish: 'punire' }], ['force', 'forza', 'P', 'share of your army, in percent', 30]], ex: 'war country=VEN aim=punish force=30' },
  bomb: { eng: 'bombarda', does: 'bomb a country you are at war with', a: [['country', 'paese', 'C'], ['target', 'su', 'E', 'one of: army, factories, energy, ports', 'army', { army: 'esercito', factories: 'fabbriche', energy: 'energia', ports: 'porti' }], ['force', 'forza', 'P', 'percent', 30], ['months', 'mesi', 'N', 'for how many months', 6]], ex: 'bomb country=VEN target=energy force=30 months=6', pre: 'war country=VEN aim=punish force=30' },
  peace: { eng: 'pace', does: 'ask a country you fight for peace', a: [['country', 'paese', 'C']], ex: 'peace country=VEN', pre: 'war country=VEN aim=punish force=30' },
  blockade: { eng: 'blocca', does: 'blockade the ports of a country', a: [['country', 'paese', 'C']], ex: 'blockade country=CUB' },
  build: { eng: 'costruisci', does: 'have the state build something', a: [['what', 'cosa', 'E', 'one of: hospital, school, university, road, railway, port, crossing', null, { hospital: 'ospedale', school: 'scuola', university: 'universita', road: 'strada', railway: 'ferrovia', port: 'porto', crossing: 'valico' }], ['size', 'taglia', 'N', 'size, from 1 (small) up', 1]], fixed: { chi: 'stato' }, ex: 'build what=hospital size=1' },
  reform: { eng: 'riforma', does: 'change the rules of the state', a: [['form', 'forma', 'E', 'one of: parliamentary, presidential, monarchy, absolute-monarchy, one-party, theocracy', null, { parliamentary: 0, presidential: 1, monarchy: 2, 'absolute-monarchy': 3, 'one-party': 4, theocracy: 5 }], ['route', 'strada', 'E', 'one of: law, referendum, decree, force', 'law', { law: 'legge', referendum: 'referendum', decree: 'decreto', force: 'forza' }]], fixed: { cosa: 'regole' }, ex: 'reform form=presidential route=law' },
  'print-money': { eng: 'debito.stampa', does: 'have the central bank print money to pay the state', a: [['percent', 'quota', 'N', 'percent of GDP']], ex: 'print-money percent=5' },
  imf: { eng: 'debito.fondo', does: 'deal with the IMF', a: [['action', 'azione', 'E', 'one of: call, leave, negotiate', 'call', { call: 'chiama', leave: 'rompi', negotiate: 'tratta' }]], ex: 'imf action=call' },
  'stop-paying': { eng: 'debito.smetti', does: 'stop paying a group of lenders', a: [['who', 'chi', 'E', 'one of: all, private, foreign, domestic', 'all', { all: 'tutti', private: 'privati', foreign: 'fuori', domestic: 'casa' }]], ex: 'stop-paying who=all' },
}
const TRY = ['UKR', 'USA', 'CHN', 'BRA', 'DEU', 'IND', 'TUR', 'KEN', 'ARG', 'EGY', 'JPN', 'MEX', 'ZAF', 'RUS', 'VEN', 'CUB']
function gestureCall(E, C, p, name, kv, w = 0) { // -> {ok, text, argsErr}
  const g = GEST[name]
  if (!g) { const sg = near(name, Object.keys(GEST).map(k => [k, g?.does || ''])); return { argsErr: `There is no gesture "${name}".` + (sg.length ? ' Did you mean ' + sg.map(x => x[1]).join(' or ') + '?' : '') + ` Gestures: ${Object.keys(GEST).join(', ')}.` } }
  const need = g.a.filter(a => a[4] == null).map(a => a[0]), have = Object.keys(kv)
  const unk = have.filter(k => !g.a.some(a => a[0] === k))
  if (unk.length) { const sg = near(unk[0], g.a.map(a => [a[0], ''])); return { argsErr: `Gesture "${name}" has no argument "${unk[0]}".` + (sg.length ? ` Did you mean ${sg[0][1]}?` : '') + ` Arguments: ${g.a.map(a => a[0]).join(', ')}. Example: do ${g.ex}` } }
  const miss = need.filter(k => !(k in kv))
  if (miss.length) return { argsErr: `Gesture "${name}" needs ${miss.join(' and ')}. ` + g.a.map(a => `${a[0]} = ${a[2] === 'C' ? 'a country code like UKR' : a[3]}`).join('; ') + `. Example: do ${g.ex}` }
  const args = { ...(g.fixed || {}) }
  for (const a of g.a) {
    let v = kv[a[0]]; if (v === undefined) v = a[4]
    if (a[2] === 'C') { const i = findCountry(C, v); if (i === null) return { argsErr: noCountry(C, v) }; if (i === p) return { argsErr: 'That is your own country: pick another one.' }; v = C.P[i].id }
    else if (a[2] === 'N' || a[2] === 'P') { const m = String(v).match(/^-?[\d.]+/); if (!m) return { argsErr: `"${a[0]}" must be a number (${a[3]}); you wrote "${v}".` }; v = a[2] === 'P' ? +m[0] / 100 : +m[0] }
    else if (a[2] === 'E') { const map = a[5], key = String(v).toLowerCase(); if (!(key in map)) { const sg = near(key, Object.keys(map).map(k => [k, ''])); return { argsErr: `"${v}" is not a valid ${a[0]}. ${cap(a[3])}.` + (sg.length ? ` Did you mean ${sg[0][1]}?` : '') } }; v = map[key] }
    args[a[1]] = v
  }
  const r = E.gesto(p, g.eng, args, w)
  const t = C.clean(r.detto ? bi2(r.detto) : r.perche ? bi2(r.perche) : '')
  return { ok: !!r.ok, text: t || (r.ok ? 'Done.' : 'Refused.'), why: r.ok && r.perche ? C.clean(bi2(r.perche)) : '' }
}
const bi2 = (o) => typeof o === 'string' ? bi(o) : (o.en ?? o.it ?? '')

// ---------------------------------------------------------------- what can be ordered
function orders(E, C, p, word) {
  const id = C.P[p].id, lv = buildLevers(E, C), cur = E.leve(p), v = E.val(p); C.setCountry(p)
  say(`ORDERS FOR ${C.nm(p).toUpperCase()} (${id})`)
  say('Use them in a game like:  node world.mjs ' + id + ' "month 3; set <code> <value>; do <gesture> k=v; month 6"')
  say('')
  const ok = lv.filter(l => isFinite(cur[l.i]))
  let list = word ? ok.filter(l => (l.code + ' ' + l.name).toLowerCase().includes(word.toLowerCase())) : ok.filter(l => l.headline)
  if (word && !list.length) {
    const sg = near(word, ok.map(l => [l.code, l.name]), 5)
    say(`No lever matches "${word}".` + (sg.length ? ' Did you mean ' + sg.map(x => x[1]).join(', ') + '?' : '')); say(''); return
  }
  const LIM = word ? 60 : 200
  say(`LEVERS (set <code> <value>): ${list.length} ${word ? 'match "' + word + '"' : 'main ones; add a word to search all ' + ok.length + ', e.g.  orders tariff'}`)
  say('code'.padEnd(30) + 'now'.padEnd(14) + 'range'.padEnd(28) + 'who must agree, delay')
  for (const l of list.slice(0, LIM)) {
    say(col(l.code, 30) + col(SHOWV(l, cur[l.i]), 14) + col(range(l), 28) + `${APPROVE[l.accordo] || l.accordo}, ${l.mesi} month${l.mesi == 1 ? '' : 's'}`)
    say('    ' + l.name)
  }
  if (list.length > LIM) say(`... and ${list.length - LIM} more: narrow it with a word.`)
  if (!word) {
    say(''); say('GESTURES (do <gesture> name=value ...). Each example below was tried on a copy of the world just now:')
    for (const [name, g] of Object.entries(GEST)) {
      let shown = null
      const first = (g.ex.match(/country=([A-Z]{3})/) || [])[1]
      const cands = g.a.some(a => a[2] === 'C') ? [first, ...TRY].filter((c, k, ar) => c !== id && ar.indexOf(c) === k) : [id]
      for (const c of cands.slice(0, 8)) {
        const sw = (t) => t.replace(/country=[A-Z]{3}/g, 'country=' + c)
        const ex = sw(g.ex), pre = g.pre ? sw(g.pre) : null
        const r = E.twin(w => {
          if (pre) { const q = pre.split(/\s+/); gestureCall(E, C, p, q[0], parseKV(q.slice(1)), w) }
          return gestureCall(E, C, p, name, parseKV(ex.split(/\s+/).slice(1)), w)
        })
        const exs = (pre ? 'do ' + pre + '; ' : '') + 'do ' + ex
        if (r.ok) { shown = [exs, 'works now']; break }
        if (!shown) shown = [exs, 'refused now: ' + (r.text || r.argsErr)]
      }
      say(`  ${name.padEnd(15)} ${g.does}`)
      say(`      args: ${g.a.map(a => a[0] + (a[4] !== undefined ? '?' : '')).join(', ')}   (? = optional)`)
      say(`      example: ${shown[0]}   [${shown[1].slice(0, 110)}]`)
    }
  }
  say('')
}
function parseKV(parts) { const kv = {}; for (const t of parts) { const m = t.match(/^([\w-]+)=(.*)$/); if (m) kv[m[1]] = m[2] } return kv }

// ---------------------------------------------------------------- voices
const MIN_LINES = 8, MAX_LINES = 14, MAX_WORDS = 20, MAX_PER_KEY = 2
const keyList = (kind) => Object.entries(KEYS).filter(([, k]) => k.kind === kind)
const commonKeys = () => Object.entries(KEYS).filter(([, k]) => k.seen != null).sort((a, b) => b[1].seen - a[1].seen).slice(0, 8).map(x => x[0])
const whoIs = (v) => `${v.name}, ${v.age}, ${v.job}, ${v.place}`
const nums = (C, v) => { // the numbers the keys read, from one set of values
  const g = (id) => { const i = C.ix.get(id); return i === undefined ? NaN : v[i] }
  return { rise: g('inflazione'), jobless: g('lavoro.senza'), pay: g('lavoro.paga') / g('prezzi') }
}
function monthFacts(E, C, p, m) { // the facts of month m that touch this country, once each, biggest first
  const id = C.P[p].id, seen = new Set(), F = []
  for (const r of E.tav('cronaca', p).filter(r => r[0] === m && r[7] >= 0.99).sort((a, b) => b[6] - a[6])) {
    const en = C.clean(bi(r[5])); if (seen.has(en)) continue; seen.add(en)
    F.push({ code: r[1], en, from: r[2], to: r[3], me: id })
  }
  return F
}
function monthKeys(F, H, t, ord) { // every key that speaks in month t, orders first, then news, then numbers
  const hit = [], at = (k) => k >= 0 ? H[k] : null
  for (const [key, K] of Object.entries(KEYS)) {
    let why = K.f(F, H[t], at(t - 12), H[0], ord)
    if (K.kind === 'number' && why.length && t >= 1 && K.f([], H[t - 1], at(t - 13), H[0], []).length) why = [] // it was already true last month
    if (why.length) hit.push({ key, kind: K.kind, why })
  }
  return hit.sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind])
}
// A voice can also be heard from another country. Then she speaks only of what passes between the two: the tariff you put on her country,
// the sanctions, the war, the peace, the trade deal, the help. What happens to her for other reasons, whoever plays elsewhere doesn't hear.
function voiceStart(v, far) { return { v, far: far || null, used: new Set(), spoke: [], H: [], pending: [], open: [] } }
function voiceSpeak(S, F, t) { // -> {key, why, line} or null. Never the same line twice; if a key has none left, the next key may speak.
  if (S.far) S.pending = [] // the orders are for another country
  for (const o of S.open) o.since.push(...S.pending)
  const due = S.open.findIndex(o => t - o.t >= RETURN_MONTHS)
  if (due >= 0) { // what she said six months ago comes before anything new
    const o = S.open.splice(due, 1)[0], m = MENDED[o.line.when], is = m && m.f(S.H[o.t], S.H[t], o.since) ? 'mended' : 'still'
    if (o.line.later[is]) { const r = { key: o.line.when, why: [`In ${date(o.t)} ${S.v.name} said: "${o.line.en}"`], line: { to: o.line.to, ...o.line.later[is] }, t }; S.spoke.push(r); return r }
  }
  if (S.far) F = F.filter(x => x.from === S.far || x.to === S.far)
  const hit = monthKeys(F, S.H, t, S.pending).filter(h => !S.far || h.kind === 'news')
  for (const h of hit) {
    const i = S.v.lines.findIndex((l, k) => l.when === h.key && !S.used.has(k))
    if (i >= 0) { if (S.v.lines[i].later) S.open.push({ t, line: S.v.lines[i], since: [] }); S.used.add(i); const r = { key: h.key, why: h.why, line: S.v.lines[i], t }; S.spoke.push(r); return r }
  }
  return null
}
const voiceText = (S, line) => `${whoIs(S.v)}${S.home ? ', ' + S.home : ''}${line.to ? ', to ' + line.to : ''}: "${line.en}"`

function voiceCheck(C, file) { // -> {v, errors, warnings}
  const errors = [], warnings = []
  let raw, v
  try { raw = fs.readFileSync(path.resolve(file), 'utf8') } catch { return { errors: [`Cannot read the file "${file}". Check the name and the folder.`], warnings } }
  try { v = JSON.parse(raw) } catch (e) { return { errors: [`The file is not valid JSON (${e.message}). Check commas, quotes and brackets.`], warnings } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { errors: ['The file must hold one JSON object with country, place, name, age, job, by and lines.'], warnings }
  const code = String(v.country || '').toUpperCase()
  if (!v.country) errors.push('"country" is missing: write the 3-letter code, like ITA.')
  else if (!C.pi.has(code)) { const sg = near(String(v.country), C.P.map(p => [p.id, C.names[p.id]])); errors.push(`"country": there is no country "${v.country}" in this game.` + (sg.length ? ' Did you mean ' + sg.map(x => `${x[1]} (${x[2]})`).join(', ') + '?' : ' Use the 3-letter code, like ITA.')) }
  for (const f of ['name', 'job', 'place', 'by']) if (typeof v[f] !== 'string' || !v[f].trim()) errors.push(`"${f}" is missing or empty.`)
  if (typeof v.age !== 'number' || !isFinite(v.age)) errors.push('"age" must be a number, like 58 (not text).')
  if (!Array.isArray(v.lines)) { errors.push('"lines" must be a list of {"when": ..., "en": ...}.'); return { v, errors, warnings } }
  const n = v.lines.length
  if (n < MIN_LINES || n > MAX_LINES) errors.push(`There are ${n} lines; a voice needs ${MIN_LINES} to ${MAX_LINES}.`)
  const count = {}, firstOf = new Map()
  v.lines.forEach((l, i) => {
    const at = `Line ${i + 1}`
    if (!l || typeof l !== 'object') { errors.push(`${at} must be {"when": ..., "en": ...}.`); return }
    if (typeof l.when !== 'string' || !l.when) errors.push(`${at}: "when" is missing.`)
    else if (!KEYS[l.when]) { const sg = near(l.when, Object.keys(KEYS).map(k => [k, '']), 3); errors.push(`${at}: "${l.when}" is not a known key.` + (sg.length ? ' Did you mean ' + sg.map(x => x[1]).join(' or ') + '?' : ' Run "node world.mjs --voice" for the list.')) }
    else count[l.when] = (count[l.when] || 0) + 1
    if (typeof l.en !== 'string' || !l.en.trim()) { errors.push(`${at}${l.when ? ' (' + l.when + ')' : ''}: "en" is missing or empty.`); return }
    const plain = (x, where) => {
      const words = x.en.trim().split(/\s+/).length
      if (words > MAX_WORDS) errors.push(`${where}: "en" has ${words} words; at most ${MAX_WORDS}.`)
      if (/\d/.test(x.en)) errors.push(`${where}: "en" has a digit; write numbers as words or leave them out (the game's own numbers could contradict it).`)
      if (x.own != null && typeof x.own !== 'string') errors.push(`${where}: "own" must be text.`)
    }
    plain(l, `${at} (${l.when})`)
    if (l.later != null) {
      const ks = l.later && typeof l.later === 'object' && !Array.isArray(l.later) ? Object.keys(l.later) : []
      if (!ks.length || ks.some(k => !['still', 'mended'].includes(k))) errors.push(`${at} (${l.when}): "later" must be {"still": {"en": ...}, "mended": {"en": ...}}; one of the two is enough.`)
      else for (const k of ks) {
        const x = l.later[k], where = `${at} (${l.when}), later, "${k}"`
        if (!x || typeof x.en !== 'string' || !x.en.trim()) errors.push(`${where}: "en" is missing or empty.`); else plain(x, where)
        if (k === 'mended' && KEYS[l.when] && !MENDED[l.when]) errors.push(`${where}: the game can't tell when this is put right. "mended" works for: ${Object.keys(MENDED).join(', ')}.`)
      }
    }
    if (l.to != null && (typeof l.to !== 'string' || !l.to.trim())) errors.push(`${at} (${l.when}): "to" must be text: who she is talking to, like "her sister".`)
    const norm = l.en.toLowerCase().replace(/\s+/g, ' ').trim()
    if (firstOf.has(norm)) errors.push(`${at} (${l.when}): the same line as line ${firstOf.get(norm)}.`); else firstOf.set(norm, i + 1)
  })
  const never = []
  if (v.never != null) {
    if (!Array.isArray(v.never)) errors.push('"never" must be a list of {"word": ..., "why": ...}.')
    else v.never.forEach((x, i) => {
      const ok = x && typeof x === 'object' && ['word', 'why'].every(k => typeof x[k] === 'string' && x[k].trim())
      if (ok) never.push(x); else errors.push(`"never", entry ${i + 1}: it needs "word" (what this person would not say) and "why" (what they would say instead, or why they can't know it).`)
    })
    for (const x of never) {
      const re = new RegExp('(?<![\\p{L}\\p{N}])' + x.word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '(?![\\p{L}\\p{N}])', 'iu')
      v.lines.forEach((l, i) => { if (l && [l, ...Object.values(l.later && typeof l.later === 'object' ? l.later : {})].flatMap(x => x ? [x.en, x.own] : []).some(t => typeof t === 'string' && re.test(t))) errors.push(`Line ${i + 1} (${l.when}) says "${x.word}", and you wrote that this person never would: ${x.why}`) })
    }
  }
  for (const [k, c] of Object.entries(count)) if (c > MAX_PER_KEY) errors.push(`The key "${k}" has ${c} lines; at most ${MAX_PER_KEY} per key.`)
  const diff = Object.keys(count).length
  if (diff < 6) warnings.push(`Only ${diff} different keys; with fewer than 6 the voice will often stay silent.`)
  const top = commonKeys(), onTop = v.lines.filter(l => l && top.includes(l.when)).length
  if (onTop < 5) warnings.push(`Only ${onTop} lines are on the keys that come up most (${top.join(', ')}); put at least 5 there or the voice will speak rarely.`)
  if (!/\bagreed\b/i.test(String(v.deal || ''))) warnings.push('There is no "deal": "agreed" line, so this voice can be read but it can\'t enter the game. What enters becomes ours for good, with your name on it (the README says it in full). If that\'s fine with you, add the line; if you work for a person, ask them first.')
  if (!never.length && v.never == null) warnings.push('There is no "never" list. Write three or more words this person would not say, and why: people are true for what they don\'t know, too.')
  return { v, errors, warnings }
}
function voiceHelp() {
  say('VOICES - a person who lives in a real place of one country, with a few short lines.')
  say('The game shows ONE line at a time, under the news, when something happens in that country. Never the same line twice in one game.')
  say('Check a file and see where it speaks:  node world.mjs --voice FILE.json')
  say('Hear it inside a game:                 node world.mjs ITA "month 3; set tax-vat 25; month 24" --voice FILE.json')
  say('')
  say('THE KEYS (the "when" of a line). "how often" = one run of the real game, no orders, 36 months, all 199 countries.')
  const groups = [['news', 'FROM THE NEWS OF THE COUNTRY'], ['number', 'FROM THE NUMBERS (speaks when the condition becomes true)'], ['order', 'FROM YOUR ORDERS (speaks the month after you give the order)']]
  for (const [kind, title] of groups) {
    say(title)
    for (const [key, K] of keyList(kind)) {
      say('  ' + key.padEnd(24) + K.says)
      say(' '.repeat(26) + (K.seen == null ? 'when you order it' : `in ${K.seen} of 199 countries within 36 months`))
    }
  }
  say(`In a typical country at least one news or number key speaks in ${MEDIAN_MONTHS} of the 36 months (median over the 199 countries).`)
  say('If two keys speak in one month: your orders first, then the news, then the numbers. One line a month at most.')
  say('Whoever plays ANOTHER country hears her too, but only of what passes between the two: a tariff, sanctions, a war, a peace, a trade deal, help.')
  say('Hear her from abroad:                  node world.mjs USA "month 3; do tariff country=CHN percent=40; month 12" --voice FILE.json   (for somebody in China)')
  say('')
  say('RULES OF A GOOD FILE')
  say(`  - ${MIN_LINES} to ${MAX_LINES} lines, at least 6 different keys, at most ${MAX_PER_KEY} lines on one key.`)
  say(`  - At least 5 lines on the keys that come up most: ${commonKeys().join(', ')}.`)
  say(`  - "en": at most ${MAX_WORDS} words, no digits (a number could contradict the game), no two lines alike.`)
  say('  - A line says what this person sees or does, not what the news says. Write it so it still fits if the news is worse or milder than you imagine.')
  say('  - "never": words this person would not use, each with the reason. It is about her, not her trade: Rosaria knows the word "inflation", and at the counter she says flour has gone up.')
  say('    The check stops a line that uses one, today and when somebody writes her next lines. (An idea of rosetta, on The Colony.)')
  say('  - "to" (optional): who she is talking to, when she would say it to that person and to nobody else. Whoever plays only overhears her.')
  say('    Rosaria tells her sister that she changes the price card on Sunday night; she would never tell a customer. (From a question of excelsior, on The Colony.)')
  say(`  - "later" (optional): she comes back to it, once, ${RETURN_MONTHS} months after: {"still": {"en": ...}, "mended": {"en": ...}}. "mended" if it has been put right, "still" if not.`)
  say('    Write what she does now, and let whoever plays work out why. The page shows her first line above it. (An idea of cinnabar, on The Colony.)')
  for (const [k, m] of Object.entries(MENDED)) say(`      ${k.padEnd(13)} is mended when ${m.says}`)
  say('      any other key has only "still"')
  say('  - "own" (optional): the same line in the language she would say it in. Other fields are ignored.')
  say('  - "deal": write "agreed" if the deal in the README is fine with you: what enters the game is ours for good, with your name on it. If you work for a person, ask them first.')
  say('')
  say('TEMPLATE')
  say('{ "country": "ITA", "place": "a real place", "name": "A Name", "age": 58, "job": "what she does, like: runs a bakery", "by": "who wrote it", "deal": "agreed",')
  say('  "never": [{"word": "inflation", "why": "She says flour has gone up."}, ...],')
  say('  "lines": [')
  say('    {"when": "prices-up", "en": "What she sees or does, in her words.", "own": "Optional: the same line in her language."},')
  say('    {"when": "disaster", "en": "..."}, {"when": "jobs-lost", "en": "..."}, ... 8 to 14 lines in all')
  say('  ]')
  say('}')
}

// ---------------------------------------------------------------- playing
const FALL = { 1: 'you lost the election', 2: 'the army threw you out', 3: 'the streets brought your government down', 4: 'the country votes again and you step down', 5: 'you lost the war, and power with it', 6: 'the rebels took the capital' }
const fallWhy = (k) => FALL[k] || 'you are no longer in charge'
const WHYTOP = 3

function parseScript(txt) {
  return String(txt).split(';').map(s => s.trim()).filter(Boolean).map(s => {
    const w = s.split(/\s+/), cmd = w[0].toLowerCase()
    return { raw: s, cmd, args: w.slice(1) }
  })
}
function changes(C, v0, v1, e0, e1, p) {
  const rows = []
  for (const nid of SHEETIDS) {
    const i = C.ix.get(nid); if (i === undefined || nid === 'potere.manca') continue
    const a = v0[i], b = v1[i]; if (!isFinite(a) || !isFinite(b)) continue
    const lab = SHEET.flatMap(g => g[1]).find(x => x[0] === nid)[1]
    const sa = C.fmt(i, a, e0), sb = C.fmt(i, b, e1); if (sa === sb) continue
    const u = C.N[i].u, rel = Math.abs(a) > 1e-9 ? Math.abs(b - a) / Math.abs(a) : Math.abs(b - a) > 0 ? 1 : 0
    const small = u === '%' ? Math.abs(b - a) < 0.002 : rel < 0.01
    if (small) continue
    rows.push({ i, lab, sa, sb, score: u === '%' ? Math.abs(b - a) * 10 + rel * 0.2 : rel })
  }
  return rows.sort((x, y) => y.score - x.score)
}
function why(C, v0, v1, e0, e1, i, depth = 0, lines = [], share = null) {
  const n = C.N[i], pad = '  '.repeat(depth + 1)
  if (depth > 0) lines.push(`${pad}${C.label(i)}: ${C.fmt(i, v0[i], e0)} -> ${C.fmt(i, v1[i], e1)}${share != null ? `  (${Math.round(share * 100)}% of the move above)` : ''}`)
  if (depth >= 3 || n.fa === 'foglia' || !n.parti.length) { if (n.fa === 'foglia' && depth > 0 && n.leve.length) lines.push(pad + '  (this one is directly moved by an order or a rule)'); return lines }
  const cs = n.parti.map(([j, x]) => {
    let c
    if (n.fa === 'somma') c = n.k * x * (v1[j] - v0[j])
    else c = (v0[j] > 0 && v1[j] > 0) ? x * Math.log(v1[j] / v0[j]) : 0
    return { j, c: isFinite(c) ? c : 0 }
  })
  const tot = cs.reduce((a, b) => a + Math.abs(b.c), 0); if (tot < 1e-15) return lines
  for (const q of cs.sort((a, b) => Math.abs(b.c) - Math.abs(a.c)).slice(0, depth === 0 ? WHYTOP : 2)) {
    if (Math.abs(q.c) / tot < 0.05) break
    why(C, v0, v1, e0, e1, q.j, depth + 1, lines, Math.abs(q.c) / tot)
  }
  return lines
}

function roughRide(E, C, p) { // five orders that wake up a voice, spread over the 36 months, as the text of a game
  const lv = buildLevers(E, C), cur = E.leve(p), steps = []
  let t = 2
  for (const [codes, dir] of [[['tax-vat', 'tax-income'], 1], [['spend-pensions', 'spend-pensions-share'], -1], [['spend-education', 'spend-education-share'], 1], [['spend-health', 'spend-health-share'], 1], [['tax-vat', 'tax-income'], -1]]) {
    const l = codes.map(k => lv.find(x => x.code === k)).find(x => x && isFinite(cur[x.i])); if (!l) continue
    const x = Math.min(l.max, Math.max(l.min, l.u === '%' ? cur[l.i] + dir * (l.code.startsWith('tax') ? 0.04 : cur[l.i] * 0.2) : cur[l.i] * (1 + dir * 0.2)))
    const txt = l.u === '%' ? String(+(x * 100).toFixed(1)) : String(+x.toPrecision(3)), pv = parseVal(l, txt)
    if (pv.err || Math.abs(pv.v - cur[l.i]) < 1e-9) continue
    steps.push(`month ${t}`, `set ${l.code} ${txt}`); t += 6
  }
  return [...steps, `month ${END}`].join('; ')
}
const times = (n) => n === 0 ? 'never' : n === 1 ? 'once' : n + ' times'
function voiceSummary(E, v, spoke, used, left) { // after a game, or after the two games of a check
  say(left)
  const rest = v.lines.map((l, i) => [l, i]).filter(x => !used.has(x[1]))
  if (spoke.length) say('Keys that spoke: ' + [...new Set(spoke.map(r => r.key))].join(', ') + '.')
  if (rest.length) { say(`Lines not heard yet (${rest.length}):`); for (const [l] of rest) say(`  [${l.when}] ${l.en}`) }
  else say('Every line was heard.')
}

async function play(E, C, p, script, opts) {
  const id = C.P[p].id; C.setCountry(p)
  const steps = parseScript(script), norm = []
  const v0 = E.val(p), e0 = C.eOf(v0), lv = buildLevers(E, C), byCode = new Map(lv.map(l => [l.code, l]))
  const hers = opts.voice ? C.pi.get(String(opts.voice.country).toUpperCase()) : p // the country she lives in, yours or another
  const VS = opts.voice ? voiceStart(opts.voice, hers === p ? null : id) : null, base = out.length
  if (VS) { VS.H[0] = nums(C, hers === p ? v0 : E.val(hers)); VS.show = []; if (hers !== p) VS.home = C.nm(hers) }
  if (!opts.alone) E.gesto(p, 'prendi')
  say(`GAME: ${C.nm(p)} (${id}), starting ${date(E.mese())}. Orders: ${script}`)
  let fell = 0, ended = false, played = false
  const newsFor = (m) => {
    const mine = E.tav('cronaca', p).filter(r => r[0] === m && r[7] >= 0.99).sort((a, b) => b[6] - a[6])
    const seen = new Set(), pick = []
    for (const r of mine) { const k = r[5]; if (!seen.has(k)) { seen.add(k); pick.push(r) } }
    const world = E.tav('cronaca', p, 'mondo').filter(r => r[0] === m && r[2] !== id && r[3] !== id).sort((a, b) => b[6] - a[6])
    const mine2 = pick.slice(0, 2).map(r => '  news: ' + C.clean(bi(r[5]) === r[5] ? r[5] : bi(r[5])))
    const w1 = world.find(r => !seen.has(r[5]))
    return { mine: mine2, world: w1 ? '  world: ' + C.clean(w1[5]) : null }
  }
  const stepMonth = () => {
    if (E.mese() >= END) return false
    const m = E.mese(); E.passa(1); played = true
    const n = newsFor(m), f = opts.alone ? 0 : E.caduto(p)
    const lines = [...n.mine, ...(n.world ? [n.world] : [])]
    say(`${date(m + 1)}${lines.length ? '' : ': quiet month'}`.replace(/^(.*): quiet month$/, '$1: nothing notable'))
    for (const l of lines) say(l)
    if (VS) {
      VS.H[m + 1] = nums(C, E.val(hers))
      const r = voiceSpeak(VS, monthFacts(E, C, hers, m), m + 1); VS.pending = []
      if (r) {
        const shown = lines.join('\n'), because = r.why.slice(0, 2).filter(w => !shown.includes(w))
        if (because.length) say('  because: ' + because.join(' '))
        say('  voice: ' + voiceText(VS, r.line))
        if (r.line.own) say('         "' + r.line.own + '"')
        VS.show.push(date(m + 1), ...r.why.slice(0, 2).map(w => '  ' + w), '    ' + voiceText(VS, r.line), ...(r.line.own ? ['      "' + r.line.own + '"'] : []))
      }
    }
    if (f && opts.voiceOnly) { if (!fell) { fell = f; VS.show.push(date(m + 1), '  (here you would fall: ' + fallWhy(f) + '. A real game stops; this check goes on, so that you hear the rest.)') } return true }
    if (f) { fell = f; say(`*** YOU FELL in ${date(m + 1)}: ${fallWhy(f)}. The game stops here. ***`); return false }
    return true
  }
  let alive = true
  for (const s of steps) {
    if (fell && !opts.voiceOnly) { say(`(Not played, because you fell: ${s.raw})`); continue }
    const where = `[${date(E.mese())}]`
    if (s.cmd === 'month') {
      const t = +s.args[0]
      if (!isFinite(t) || s.args.length !== 1) { say(`${where} "${s.raw}": month wants a number from 0 to ${END}, like: month 6 (0 is January 2027, ${END} is January 2030).`); norm.push(s.raw); continue }
      if (E.mese() >= END) { say(`${where} "${s.raw}": not played. The demo ends at month ${END}.`); continue }
      if (t <= E.mese()) { say(`${where} "${s.raw}": we are already at month ${E.mese()}; ask for a later month.`); continue }
      const target = Math.min(t, END); if (t > END) say(`${where} month ${t} is past the end of the demo; playing to month ${END}.`)
      norm.push('month ' + target)
      while (E.mese() < target && alive) alive = stepMonth()
      if (alive && E.mese() >= END) ended = true
    } else if (s.cmd === 'set') {
      norm.push(s.raw)
      if (s.args.length < 2) { say(`${where} "${s.raw}": set wants a lever code and a value, like: set tax-vat 25. Run "node world.mjs ${id} orders" for the codes.`); continue }
      if (E.mese() >= END) { say(`${where} "${s.raw}": not played. The demo ends at month ${END}; no more orders count.`); continue }
      const l = byCode.get(s.args[0].toLowerCase())
      if (!l) { const sg = near(s.args[0], lv.filter(x => !x.hidden).map(x => [x.code, x.name]), 3); say(`${where} "${s.raw}": there is no lever "${s.args[0]}".` + (sg.length ? ' Did you mean ' + sg.map(x => x[1]).join(', ') + '?' : '') + ` ("node world.mjs ${id} orders <word>" searches the levers.)`); continue }
      const cur = E.leve(p)[l.i]
      if (!isFinite(cur)) { say(`${where} "${s.raw}": ${l.name} does not apply to ${C.nm(p)}.`); continue }
      if (l.hidden) { say(`${where} "${s.raw}": this lever is not one you can type; use a gesture (see orders).`); continue }
      const pv = parseVal(l, s.args.slice(1).join(' ')); if (pv.err) { say(`${where} "${s.raw}": ${l.code} ${pv.err}. Now it is ${SHOWV(l, cur)}; allowed ${range(l)}.`); continue }
      if (pv.v < l.min - 1e-9 || pv.v > l.max + 1e-9) { say(`${where} "${s.raw}": out of range. ${l.code} must be ${range(l)}; you asked ${SHOWV(l, pv.v)}.`); continue }
      E.leva(p, l.i, pv.v); const now = E.leve(p)[l.i], tol = Math.max(1e-6, Math.abs(pv.v) * 1e-4 + (l.passo || 0) * 0.01)
      if (VS && Math.abs(now - cur) > tol) VS.pending.push({ code: l.code, dir: now > cur ? 1 : -1 })
      const base = `${where} set ${l.code} ${SHOWV(l, pv.v)}`
      if (Math.abs(now - pv.v) <= tol) say(`${base}: PASSED (${l.name}: ${SHOWV(l, cur)} -> ${SHOWV(l, now)}; takes ${l.mesi} month${l.mesi == 1 ? '' : 's'} to show)`)
      else if (Math.abs(now - cur) <= tol) say(`${base}: REFUSED (${APPROVE[l.accordo]}; it stays at ${SHOWV(l, cur)})`)
      else say(`${base}: PARTLY PASSED (${APPROVE[l.accordo]}; ${SHOWV(l, cur)} -> ${SHOWV(l, now)}, not the ${SHOWV(l, pv.v)} you asked)`)
    } else if (s.cmd === 'do') {
      norm.push(s.raw)
      if (!s.args.length) { say(`${where} "do" needs a gesture name. Gestures: ${Object.keys(GEST).join(', ')}.`); continue }
      if (E.mese() >= END) { say(`${where} "${s.raw}": not played. The demo ends at month ${END}; no more orders count.`); continue }
      const r = gestureCall(E, C, p, s.args[0].toLowerCase(), parseKV(s.args.slice(1)))
      if (r.argsErr) say(`${where} "${s.raw}": NOT SENT. ${r.argsErr}`)
      else say(`${where} do ${s.args[0]}: ${r.ok ? 'PASSED' : 'REFUSED'} - ${r.text}`)
    } else if (s.cmd === 'seed') {
      if (played) { say(`${where} "${s.raw}": the seed can only be set before the first month.`); continue }
      const n = parseInt(s.args[0]); if (!isFinite(n)) { say(`"${s.raw}": seed wants a whole number, like: seed 7`); continue }
      E.gesto(p, 'dadi', { seme: n }); norm.push('seed ' + n)
    } else {
      const sg = near(s.cmd, ['month', 'set', 'do', 'seed'].map(x => [x, '']))
      say(`${where} "${s.raw}": I don't know the order "${s.cmd}".` + (sg.length ? ` Did you mean "${sg[0][1]}"?` : '') + ' Orders are: month N; set <code> <value>; do <gesture> k=v; seed N.')
    }
  }
  if (alive && !played) { while (E.mese() < Math.min(1, END) && alive) alive = stepMonth() }
  if (E.mese() >= END && !fell) ended = true
  if (VS && opts.voiceOnly) { // only the months where the voice speaks, then a summary
    out.length = base
    for (const t of VS.show) say(t)
    if (!VS.spoke.length) say('  (silence: nothing happened that this voice has a line for)')
    return VS
  }
  const v1 = E.val(p), e1 = C.eOf(v1)
  say('')
  const rows = changes(C, v0, v1, e0, e1, p)
  if (opts.why != null) {
    const r = rows[opts.why - 1]
    if (!r) say(`--why ${opts.why}: there is no change number ${opts.why}; this game has ${Math.min(rows.length, 20)}.`)
    else { say(`WHY [${opts.why}] ${r.lab}: ${r.sa} -> ${r.sb}`); const ls = why(C, v0, v1, e0, e1, r.i); say(...(ls.length ? [ls.join('\n')] : ['  (nothing to split: it is a plain input of the model)'])); say('') }
  } else {
    say(`WHAT CHANGED since ${date(0)} (${rows.length ? 'biggest first; ask "--why N" for the causes' : 'nothing moved by more than 1%'}):`)
    rows.slice(0, 18).forEach((r, k) => say(`  [${k + 1}] ${r.lab}: ${r.sa} -> ${r.sb}`))
    if (rows.length > 18) say(`  ... ${rows.length - 18} smaller changes not shown`)
  }
  const pv = (nid) => { const i = C.ix.get(nid); return i === undefined ? NaN : v1[i] }
  say('')
  say('HOW THE GOVERNMENT IS DOING: ' + [
    isFinite(pv('potere.consenso')) ? `${pct(pv('potere.consenso'))} of people back it` : null,
    isFinite(pv('potere.sostegno')) ? `power behind it ${pct(pv('potere.sostegno'))}` : null,
    isFinite(pv('potere.manca')) ? (pv('potere.manca') > 0 ? `next election in ${Math.round(pv('potere.manca'))} months` : 'no election due') : null,
    isFinite(pv('potere.golpe')) ? `coup chance ${pct(pv('potere.golpe'))} a year` : null].filter(Boolean).join('; ') + '.')
  say(fell ? `YOU FELL: ${fallWhy(fell)}.` : `You are still in power in ${date(E.mese())}.`)
  if (ended || E.mese() >= END) say(`THE DEMO ENDS HERE: it covers ${END} months (to ${date(END)}). The full game goes on longer.`)
  const fin = norm.join('; ')
  if (VS) { say(''); voiceSummary(E, VS.v, VS.spoke, VS.used, `${VS.v.name} spoke ${times(VS.spoke.length)} in ${E.mese()} months.`) }
  say('Replay this exact game:  node world.mjs ' + id + ' "' + fin + '"' + (VS ? ' --voice ' + opts.voiceFile : ''))
}

// ---------------------------------------------------------------- help and main
function help(C) {
  say('world.mjs - a geopolitics game with 199 real countries. You lead one for up to 36 months and see what your choices do.')
  say('Everything runs here in the terminal; the same words always give the same game.')
  say('')
  say('  node world.mjs ITA                      the opening sheet of a country (code or name)')
  say('  node world.mjs ITA orders               what you can order (add a word to search: orders tax)')
  say('  node world.mjs ITA "month 3; set tax-vat 25; do aid country=UKR millions=100; month 12"')
  say('                                          play: dials (set), gestures (do), time (month N, 0 = Jan 2027)')
  say('  ... --why 2                             after a game: why did change number 2 happen')
  say('  node world.mjs --voice FILE.json        check a voice file (a person who speaks under the news), then hear it in two games of 36 months')
  say('  node world.mjs ITA "month 24" --voice FILE.json     the same inside a game; "node world.mjs --voice" explains the file')
  say('')
  say('Countries (code name):')
  const items = C.P.map(p => `${p.id} ${C.names[p.id]}`)
  let line = ''
  for (const it of items) { if ((line + it).length > 96) { say('  ' + line.trimEnd()); line = '' } line += it.padEnd(30 > it.length ? it.length + 2 : it.length + 2) }
  if (line) say('  ' + line.trimEnd())
}
async function main() {
  const argv = process.argv.slice(2); let why_ = null
  const wi = argv.indexOf('--why'); if (wi >= 0) { why_ = parseInt(argv[wi + 1]); argv.splice(wi, 2); if (!(why_ >= 1)) die('--why wants a change number, like: --why 2') }
  let voiceArg = null
  const vi = argv.indexOf('--voice'); if (vi >= 0) { const nx = argv[vi + 1]; voiceArg = nx && !nx.startsWith('--') ? nx : ''; argv.splice(vi, voiceArg ? 2 : 1) }
  const E = await boot(), C = new Ctx(E)
  if (voiceArg === '') { voiceHelp(); return flush() }
  let voice = null
  if (voiceArg) {
    const r = voiceCheck(C, voiceArg)
    if (r.errors.length) { say(`PROBLEMS in ${voiceArg} (${r.errors.length}):`); r.errors.forEach(e => say('  - ' + e)); if (r.warnings.length) { say('Also, to think about:'); r.warnings.forEach(w => say('  - ' + w)) } say('Fix them and run again. "node world.mjs --voice" lists the keys and the rules.'); flush(); process.exit(1) }
    voice = r.v; for (const w of r.warnings) say('WARNING: ' + w)
    if (argv.length <= 1) { // the voice's own country, no orders
      const q = argv.length ? findCountry(C, argv[0]) : C.pi.get(String(voice.country).toUpperCase())
      if (q === null) die(noCountry(C, argv[0]))
      if (C.P[q].id !== String(voice.country).toUpperCase()) die(`This voice lives in ${String(voice.country).toUpperCase()}, not in ${C.P[q].id}.`)
      const id = C.P[q].id, ride = roughRide(E, C, q), opt = { why: null, voice, voiceFile: voiceArg, voiceOnly: true }
      say(`${whoIs(voice)} (${C.names[id]}): ${voice.lines.length} lines, by ${voice.by}.`)
      say(''); say(`THE COUNTRY LEFT ALONE, ${END} months:`)
      const A = await play(E, C, q, `month ${END}`, { ...opt, alone: true })
      const E2 = await boot(), C2 = new Ctx(E2)
      say(''); say(`THE SAME MONTHS WITH SOMEBODY GIVING ORDERS ("${ride}"):`)
      const B = await play(E2, C2, q, ride, opt)
      say(''); voiceSummary(E2, voice, [...A.spoke, ...B.spoke], new Set([...A.used, ...B.used]), `${voice.name} spoke ${times(A.spoke.length)} in the country left alone, ${times(B.spoke.length)} with orders.`)
      say(`Now hear it in a game of yours:  node world.mjs ${id} "${ride}" --voice ${voiceArg}`)
      return flush()
    }
  }
  if (!argv.length || /^(-h|--help|help)$/.test(argv[0])) { help(C); return flush() }
  const p = findCountry(C, argv[0]); if (p === null) die(noCountry(C, argv[0]))
  if (argv[1] === 'orders') { orders(E, C, p, argv.slice(2).join(' ')); return flush() }
  if (argv.length === 1) { sheet(E, C, p); return flush() }
  if (argv.length > 2 && argv[1] !== 'orders') die('Put all orders in ONE quoted text, separated by ";". Example: node world.mjs ' + C.P[p].id + ' "month 3; set tax-vat 25; month 6"')
  if (voice && C.P[p].id !== String(voice.country).toUpperCase()) say(`${voice.name} lives in ${C.names[String(voice.country).toUpperCase()]}. You will hear ${voice.name.split(' ')[0]} when something you do, or something done to you, passes between the two countries.`)
  await play(E, C, p, argv[1], { why: why_, voice, voiceFile: voiceArg })
  flush()
}
// Run it, or import what you need from it.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error('Something went wrong: ' + (e && e.message)); process.exit(1) })
export { boot, Ctx, bi, cap, date, grp, pct, scaled, trunc, RATE_OF }

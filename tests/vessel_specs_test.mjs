// Proposal sample: converted values match the factors in data/schema/vessel_specs_sample.json.
// No browser. Does not read or write live vessel pages.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const samplePath = root + 'data/schema/vessel_specs_sample.json';
const schemaPath = root + 'data/schema/Vessel_Specs_2026-12.md';
const vesselsPath = root + 'data/vessels.json';
const sampleRaw = readFileSync(samplePath, 'utf8');
const schemaRaw = readFileSync(schemaPath, 'utf8');
const testRaw = readFileSync(fileURLToPath(import.meta.url), 'utf8');
const sample = JSON.parse(sampleRaw);
const vessels = JSON.parse(readFileSync(vesselsPath, 'utf8'));
const DASH = /\u2014|\u2013/;
const checks = [];
const ok = (name, pass, info) => checks.push({name, pass: !!pass, info: info ?? null});

function parseDec(s) {
  const t = String(s).trim();
  if (!/^\d+(\.\d+)?$/.test(t)) throw new Error('bad decimal ' + t);
  const [i, f = ''] = t.split('.');
  return {int: BigInt(i + f), scale: f.length};
}

function formatPlaces(int, places) {
  const neg = int < 0n;
  let s = (neg ? -int : int).toString();
  s = s.padStart(places + 1, '0');
  const cut = s.length - places;
  const out = s.slice(0, cut) + '.' + s.slice(cut);
  return neg ? '-' + out : out;
}

function formatExact(int, scale) {
  let s = int.toString().padStart(scale + 1, '0');
  if (scale === 0) return s;
  const whole = s.slice(0, s.length - scale);
  const frac = s.slice(s.length - scale).replace(/0+$/, '');
  return frac ? whole + '.' + frac : whole;
}

function roundDiv(num, den, places) {
  const n = num * (10n ** BigInt(places));
  const q = n / den;
  const r = n % den;
  const rounded = r * 2n >= den ? q + 1n : q;
  return formatPlaces(rounded, places);
}

function mulExact(a, b) {
  const A = parseDec(a);
  const B = parseDec(b);
  return formatExact(A.int * B.int, A.scale + B.scale);
}

function convert(number, factor, places) {
  const A = parseDec(number);
  if (factor && typeof factor === 'object') {
    const num = A.int * BigInt(factor.num);
    const den = BigInt(factor.den) * (10n ** BigInt(A.scale));
    return roundDiv(num, den, places);
  }
  const B = parseDec(factor);
  const num = A.int * B.int;
  const den = 10n ** BigInt(A.scale + B.scale);
  return roundDiv(num, den, places);
}

function feetInches(feet, inches, factor, places) {
  const B = parseDec(factor);
  const num = (BigInt(feet) * 12n + BigInt(inches)) * B.int;
  const den = 12n * (10n ** BigInt(B.scale));
  return roundDiv(num, den, places);
}

function sameDec(a, b) {
  const A = parseDec(a);
  const B = parseDec(b);
  const scale = Math.max(A.scale, B.scale);
  const av = A.int * (10n ** BigInt(scale - A.scale));
  const bv = B.int * (10n ** BigInt(scale - B.scale));
  return av === bv;
}

function walk(node, path, visit) {
  if (Array.isArray(node)) {
    node.forEach((item, i) => walk(item, path + '[' + i + ']', visit));
    return;
  }
  if (!node || typeof node !== 'object') return;
  visit(node, path);
  for (const key of Object.keys(node)) {
    if (key === 'factors' || key === 'rounding' || key === 'directory_snapshot' || key === 'sources') continue;
    walk(node[key], path + '.' + key, visit);
  }
}

ok('schema id', sample.schema === 'rv-vessel-specs/2026-12');
ok('sample vessel is Atlantis', sample.vessel && sample.vessel.id === 'MV-0112' && sample.vessel.name === 'Atlantis');
ok('Big Kahuna is recorded as unused', sample.not_used && sample.not_used.id === 'DEMO-KAHUNA' && /fictitious/i.test(sample.vessel.why));
ok('no em or en dash in the sample, the schema note, or this test',
  !DASH.test(sampleRaw) && !DASH.test(schemaRaw) && !DASH.test(testRaw));

const factors = sample.factors;
const places = sample.rounding.places;
ok('square foot factor is 0.3048 squared', factors.ft2_to_m2 === mulExact(factors.ft_to_m, factors.ft_to_m));
ok('cubic foot factor is 0.3048 cubed', factors.ft3_to_m3 === mulExact(factors.ft2_to_m2, factors.ft_to_m));
const gal = mulExact(mulExact(mulExact(factors.us_gallon_in3, factors.inch_to_m), factors.inch_to_m), factors.inch_to_m);
ok('US gallon factor is 231 cubic inches', factors.us_gal_to_m3 === gal, gal);
ok('pound-force to kilonewton divides the newton factor by 1000',
  factors.lbf_to_kn === formatExact(parseDec(factors.lbf_n).int, parseDec(factors.lbf_n).scale + 3));
const hp = formatExact(
  parseDec(factors.hp_components.ft_lbf_per_s).int
    * parseDec(factors.hp_components.ft_to_m).int
    * parseDec(factors.hp_components.lbf_n).int,
  parseDec(factors.hp_components.ft_to_m).scale + parseDec(factors.hp_components.lbf_n).scale + 3
);
ok('horsepower factor matches 550 * 0.3048 * lbf / 1000', factors.hp_to_kw === hp, hp);

const factorStrings = [
  factors.ft_to_m, factors.inch_to_m, factors.ft2_to_m2, factors.ft3_to_m3,
  factors.lt_to_t, factors.nm_to_km, factors.us_gal_to_m3, factors.lbm_to_kg,
  factors.lbf_n, factors.lbf_to_kn, factors.hp_to_kw, factors.m_s_to_kn.num, factors.m_s_to_kn.den
];
ok('schema note quotes every stored factor', factorStrings.every(s => schemaRaw.includes(String(s))),
  factorStrings.filter(s => !schemaRaw.includes(String(s))));

const names = sample.fields.map(f => f.name);
ok('field names are unique', names.length === new Set(names).size, names.length);
ok('schema note names every field', names.every(n => schemaRaw.includes('`' + n + '`')));
ok('rounding mode is half up', sample.rounding.mode === 'half_up');

let readings = 0;
let bad = [];
walk(sample, '$', (node, path) => {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return;
  if (node.convert === false) {
    readings += 1;
    if (node.si_value != null || node.factor != null) bad.push(path + ' bare tons must stay unconverted');
    return;
  }
  if (node.published_feet != null) {
    readings += 1;
    const expect = feetInches(node.published_feet, node.published_inches || '0', node.factor, places[node.si_unit]);
    if (expect !== node.si_value) bad.push(path + ' feet ' + expect + ' != ' + node.si_value);
    return;
  }
  if (node.published_number == null || node.si_value == null) return;
  readings += 1;
  if (node.factor == null || node.factor === '1') {
    if (!sameDec(node.published_number, node.si_value)) bad.push(path + ' identity ' + node.published_number + ' != ' + node.si_value);
    return;
  }
  const expect = convert(node.published_number, node.factor, places[node.si_unit]);
  if (expect !== node.si_value) bad.push(path + ' ' + expect + ' != ' + node.si_value + ' unit ' + node.si_unit);
});
ok('every numeric reading matches its factor (' + readings + ' readings)', bad.length === 0, bad.slice(0, 8));

function promoted(list) {
  const usable = (list || []).filter(r => !r.assumed && !r.blank && r.si_value != null && r.published_number != null && r.convert !== false);
  if (!usable.length || usable.some(r => r.part)) return null;
  const vals = new Set(usable.map(r => r.si_value));
  return vals.size === 1 ? [...vals][0] : null;
}
const promoBad = [];
for (const group of [sample.fields, sample.worked_examples]) {
  for (const field of group) {
    const got = promoted(field.readings);
    const have = field.si_value == null ? null : field.si_value;
    if (got !== have) promoBad.push(field.name + ' got ' + got + ' have ' + have);
  }
}
ok('field si_value follows the agreement rule', promoBad.length === 0, promoBad.slice(0, 8));

const byId = new Map(vessels.map(v => [v.id, v]));
const snapBad = [];
for (const row of sample.directory_snapshot.rows) {
  const live = byId.get(row.id);
  if (!live) {
    snapBad.push(row.id + ' missing');
    continue;
  }
  for (const key of ['name', 'len', 'gt', 'berths', 'hull', 'cs', 'built']) {
    const a = live[key] == null ? null : live[key];
    const b = row[key] == null ? null : row[key];
    if (a !== b) snapBad.push(row.id + ' ' + key + ' directory ' + a + ' sample ' + b);
  }
}
ok('directory snapshot still matches data/vessels.json', snapBad.length === 0, snapBad);

const atlantis = sample.fields.find(f => f.name === 'displacement_t');
ok('Atlantis displacement uses the long-ton factor',
  atlantis && atlantis.readings[0].factor === factors.lt_to_t && atlantis.si_value === '3568.357');
const tons = sample.worked_examples.find(ex => ex.name === 'sette_displacement_tons');
ok('unqualified NOAA tons are not converted', tons && tons.readings[0].convert === false && tons.readings[0].si_value == null);
const metric = sample.worked_examples.find(ex => ex.name === 'lasker_displacement_t');
ok('explicit metric tons stay on factor 1', metric && metric.readings[0].factor === '1' && metric.si_value === '2524');

const fails = checks.filter(c => !c.pass);
console.log(JSON.stringify(fails, null, 1));
console.log('vessel_specs_test SUMMARY: ' + (checks.length - fails.length) + '/' + checks.length + ' passed' + (fails.length ? '; FAILED: ' + fails.map(f => f.name).join(' | ') : ''));
process.exit(fails.length ? 1 : 0);

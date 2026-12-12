// node site/roots-logic.test.mjs — the page's pure logic, plus the shipped data checked
// against the rules that read it. Exit 1 on any failure.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as L from './roots-logic.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);

// --- bins ---------------------------------------------------------------------------
eq('0 has no bin', L.binOf(0), -1);
eq('1 is the first bin', L.binOf(1), 0);
eq('2 is still the first bin', L.binOf(2), 0);
eq('3 opens the second', L.binOf(3), 1);
eq('99 is in 30-99', L.binOf(99), 3);
eq('100 opens the top bin', L.binOf(100), 4);
eq('3800 is the top bin', L.binOf(3800), 4);
eq('bin labels', [0, 1, 2, 3, 4].map((i) => L.binLabel(i)), ['1–2', '3–9', '10–29', '30–99', '100+']);
eq('state bins', [0, 9, 10, 49, 50, 149, 150, 1204].map((n) => L.binOf(n, L.STATE_BREAKS)), [-1, 0, 1, 2, 3, 3, 4, 4]);
eq('state bin labels', [0, 1, 2, 3, 4].map((i) => L.binLabel(i, L.STATE_BREAKS)), ['1–9', '10–24', '25–49', '50–149', '150+']);

// --- search -------------------------------------------------------------------------
const mk = (q, name, desc, born, place, cs) => [q, name, desc, born, place, cs, 1, 1, 'w:' + name];
const people = [
  mk('Q1', 'José Álvarez', 'Chilean physicist', 1950, 'São Paulo', ['Q155']),
  mk('Q2', 'Ann Lee', 'American physicist', 1920, 'Ohio City', ['Q30']),
  mk('Q3', 'Bo Chen', 'engineer', null, 'Taipei', ['Q865']),
  mk('Q4', 'Ana Cohen', 'economist', 1980, 'Jerusalem', ['Q801', 'Q219060']),
  mk('Q5', 'Zed Zane', 'physicist', 1950, 'Lyon', ['Q142']),
];
const names = (l) => l.map((p) => p[1]);
eq('accent-insensitive name', names(L.filterPeople(people, { q: 'jose alvarez' })), ['José Álvarez']);
eq('accent-insensitive place', names(L.filterPeople(people, { q: 'sao paulo' })), ['José Álvarez']);
eq('every word must match', names(L.filterPeople(people, { q: 'physicist chilean' })), ['José Álvarez']);
eq('words match across fields', names(L.filterPeople(people, { q: 'ohio physicist' })), ['Ann Lee']);
eq('country filter', names(L.filterPeople(people, { country: 'Q30' })), ['Ann Lee']);
eq('two-country person is in both', [L.filterPeople(people, { country: 'Q801' }).length, L.filterPeople(people, { country: 'Q219060' }).length], [1, 1]);
eq('country and query combine', names(L.filterPeople(people, { country: 'Q142', q: 'physicist' })), ['Zed Zane']);
eq('empty query is everyone', L.filterPeople(people, {}).length, 5);
eq('whitespace query is everyone', L.filterPeople(people, { q: '   ' }).length, 5);
eq('no match is empty, not everyone', L.filterPeople(people, { q: 'zzzz' }).length, 0);
{
  // The list prints "Dayton, Ohio" and "Lyon, France"; search must find what it prints.
  const nm = { countryName: (q) => ({ Q155: 'Brazil', Q30: 'United States', Q142: 'France' })[q], stateName: (q) => ({ Q1397: 'Ohio' })[q] };
  const day = [...mk('Q6', 'Dee Day', 'aviator', 1871, 'Dayton', ['Q30']), ['Q1397'], 0];
  const fx = [...people, day];
  eq('search finds the state the list prints', names(L.filterPeople(fx, { q: 'ohio', ...nm })), ['Ann Lee', 'Dee Day']);
  eq('search finds the country the list prints', names(L.filterPeople(fx, { q: 'france', ...nm })), ['Zed Zane']);
  eq('country and description words combine', names(L.filterPeople(fx, { q: 'brazil physicist', ...nm })), ['José Álvarez']);
  eq('without names, only the raw birthplace', names(L.filterPeople(fx, { q: 'ohio' })), ['Ann Lee']);
  eq('an unknown qid adds nothing', L.filterPeople(fx, { q: 'undefined', ...nm }).length, 0);
}

// --- sort (5 items, deliberately out of order: a 2-element sort hides comparator bugs)
eq('oldest first, ties by name, unknown last', names(L.sortPeople(people, 'old')), ['Ann Lee', 'José Álvarez', 'Zed Zane', 'Ana Cohen', 'Bo Chen']);
eq('newest first, unknown still last', names(L.sortPeople(people, 'new')), ['Ana Cohen', 'José Álvarez', 'Zed Zane', 'Ann Lee', 'Bo Chen']);
eq('a-z ignores accents', names(L.sortPeople(people, 'az')), ['Ana Cohen', 'Ann Lee', 'Bo Chen', 'José Álvarez', 'Zed Zane']);
{ // Three namesakes born the same year, out of order: the QID breaks the tie, so the list is stable.
  const twins = ['Q3', 'Q1', 'Q2'].map((q) => [q, 'Al', '', 1900, '', [], 0, 0, '', []]);
  eq('namesakes order by QID, in every sort', ['old', 'new', 'az'].map((m) => L.sortPeople(twins, m).map((p) => p[0])), [['Q1', 'Q2', 'Q3'], ['Q1', 'Q2', 'Q3'], ['Q1', 'Q2', 'Q3']]);
  const undated = ['Q3', 'Q1', 'Q2'].map((q) => [q, 'Al', '', null, '', [], 0, 0, '', []]);
  eq('undated namesakes too', L.sortPeople(undated, 'old').map((p) => p[0]), ['Q1', 'Q2', 'Q3']);
}
{ // Best known first: most sitelinks first, ties by name then QID, no sitelink count last.
  // Seven, misordered, with a tie and a missing count; and it is the default.
  // Fay (1) and Gus (0) are what make `(b[P.SL] || 0)` mean anything: with every count
  // 3 or more, changing the `|| 0` default to any other small number reorders nothing,
  // and the shipped data has 736 people at 0 and 661 at 1.
  const sl = (q, name, n) => { const p = [q, name, '', 1900, '', [], 0, 0, '', []]; if (n != null) p.push(n); return p; };
  const fam = [sl('Q5', 'Eve', 3), sl('Q1', 'Cy', 40), sl('Q4', 'Al', 3), sl('Q2', 'Di'),
    sl('Q3', 'Bo', 120), sl('Q6', 'Fay', 1), sl('Q7', 'Gus', 0)];
  eq('best known first, ties by name, no count last', names(L.sortPeople(fam, 'known')), ['Bo', 'Cy', 'Al', 'Eve', 'Fay', 'Di', 'Gus']);
  eq('best known is the default sort', names(L.sortPeople(fam)), names(L.sortPeople(fam, 'known')));
  eq('sitelinks sit at P.SL', L.P.SL, 10);
}
eq('fold keeps a zero', L.fold(0), '0');
eq('a bin of one number says the number', [L.binLabel(0, [1, 2, 5]), L.binLabel(1, [1, 2, 5]), L.binLabel(2, [1, 2, 5])], ['1', '2–4', '5+']);
ok('sort does not mutate', people[0][1] === 'José Álvarez');

// --- urls, centroid, state ----------------------------------------------------------
eq('wikipedia shorthand expands', L.personUrl('w:Jawed_Karim'), 'https://en.wikipedia.org/wiki/Jawed_Karim');
eq('wikidata url passes through', L.personUrl('https://www.wikidata.org/wiki/Q1'), 'https://www.wikidata.org/wiki/Q1');
eq('centroid', L.centroid([mk('a', 'a', '', 1, '', ['X']), [...mk('b', 'b', '', 1, '', ['X']).slice(0, 6), 3, 5, 'w:b']], 'X'), [2, 3]);
eq('centroid ignores pointless people', L.centroid([[...mk('a', 'a', '', 1, '', ['X']).slice(0, 6), null, null, 'w:a']], 'X'), null);
const known = new Set(['Q30', 'Q668']);
eq('state encodes', L.encodeState({ country: 'Q668', q: ' physicist ', sort: 'new' }), '?c=Q668&q=physicist&sort=new');
eq('default state is empty', L.encodeState({ country: null, q: '', sort: 'known' }), '');
eq('state round-trips', L.decodeState(L.encodeState({ country: 'Q668', q: 'a b', sort: 'az' }), known), { view: 'studied', country: 'Q668', st: null, q: 'a b', sort: 'az', nearLabel: '', km: 50 });
eq('worked view encodes first', L.encodeState({ view: 'worked', country: 'Q668', q: '', sort: 'known' }), '?v=worked&c=Q668');
eq('studied view is the default and stays out of the url', L.encodeState({ view: 'studied', country: null, q: '', sort: 'known' }), '');
eq('worked view round-trips', L.decodeState('?v=worked', known).view, 'worked');
eq('unknown view falls back', L.decodeState('?v=evil', known).view, 'studied');
eq('other view', [L.otherView('studied'), L.otherView('worked')], ['worked', 'studied']);
eq('unknown country ignored', L.decodeState('?c=Q999999', known).country, null);
eq('unknown sort falls back', L.decodeState('?sort=evil', known).sort, 'known');
eq('best known is the default and stays out of the url', [L.encodeState({ country: 'Q668', q: '', sort: 'known' }), L.decodeState('?c=Q668', known).sort], ['?c=Q668', 'known']);
eq('oldest first is now a choice, kept in the url', L.decodeState(L.encodeState({ country: 'Q668', q: '', sort: 'old' }), known).sort, 'old');
eq('life line', L.lifeLine(people[0]), 'b. 1950 · São Paulo');
eq('life line without year', L.lifeLine(people[2]), 'Taipei');

// --- where: a list says as much of the birthplace as it has not already said --------
{
  const cn = { Q30: 'United States', Q159: 'Russia', Q801: 'Israel', Q219060: 'Palestine', Q40: 'Austria' };
  const sn = { Q99: 'California', Q1439: 'Texas' };
  const sc = (country = null, st = null) => ({ country, st, countryName: (q) => cn[q], stateName: (q) => sn[q] });
  const w = (q, place, cs, st) => { const p = [q, q, '', 1975, place, cs, 1, 1, 'w:' + q]; p[L.P.ST] = st; return p; };
  const tiger = w('T', 'Cypress', ['Q30'], ['Q99']);
  const brin = w('B', 'Moscow', ['Q159'], []);
  eq('everyone: a US birthplace gets its state', L.lifeLine(tiger, sc()), 'b. 1975 · Cypress, California');
  eq('everyone: elsewhere gets the country', L.lifeLine(brin, sc()), 'b. 1975 · Moscow, Russia');
  eq('a country list adds nothing', L.lifeLine(brin, sc('Q159')), 'b. 1975 · Moscow');
  eq('the US list still gives the state', L.whereBorn(tiger, sc('Q30')), 'Cypress, California');
  eq('a state list adds nothing', L.whereBorn(tiger, sc('Q30', 'Q99')), 'Cypress');
  eq('US with no state says United States', L.whereBorn(w('U', 'Guam', ['Q30'], []), sc()), 'Guam, United States');
  eq('two countries are both named', L.whereBorn(w('J', 'Jerusalem', ['Q801', 'Q219060'], []), sc()), 'Jerusalem, Israel / Palestine');
  eq('picked one of two: the other is not repeated', L.whereBorn(w('J', 'Jerusalem', ['Q801', 'Q219060'], []), sc('Q801')), 'Jerusalem');
  eq('a birthplace that is the country is not doubled', L.whereBorn(w('A', 'Austria', ['Q40'], []), sc()), 'Austria');
  eq('nor one that is the state', L.whereBorn(w('C', 'California', ['Q30'], ['Q99']), sc()), 'California');
  eq('nor one whose label already ends in it', L.whereBorn(w('O', 'Ontario, California', ['Q30'], ['Q99']), sc()), 'Ontario, California');
  eq('nor "Southern California"', L.whereBorn(w('S', 'Southern California', ['Q30'], ['Q99']), sc()), 'Southern California');
  // whereBorn only suppresses a country the LIST has already said. A person the scope
  // does not cover still gets theirs named — app.js filters by country so it cannot ask
  // this today, but the guard is what makes `country` mean "already said" and not "any".
  eq("another country's list still names Russia", L.whereBorn(brin, sc('Q801')), 'Moscow, Russia');
  // Two birthplaces in two countries (P.ELSE): Wikidata gives Neal Mohan Lafayette, IN and
  // Lucknow. India's list printed "Lafayette" bare, as if it were an Indian town.
  {
    cn.Q668 = 'India'; cn.Q145 = 'United Kingdom'; cn.Q43 = 'Turkey';
    const mohan = w('M', 'Lafayette', ['Q30', 'Q668'], ['Q1415']); mohan[L.P.ELSE] = { Q668: 'Lucknow' };
    sn.Q1415 = 'Indiana';
    eq("India's list prints the Indian birthplace", L.whereBorn(mohan, sc('Q668')), 'Lucknow; also recorded: Lafayette, Indiana');
    eq("the US list prints the US one", L.whereBorn(mohan, sc('Q30')), 'Lafayette, Indiana; also recorded: Lucknow, India');
    eq("Indiana's list too", L.whereBorn(mohan, sc('Q30', 'Q1415')), 'Lafayette; also recorded: Lucknow, India');
    eq('everyone: both, each with its own country', L.lifeLine(mohan, sc()), 'b. 1975 · Lafayette, Indiana; also recorded: Lucknow, India');
    const mith = w('Y', 'Mardin Province', ['Q145', 'Q43'], []); mith[L.P.ELSE] = { Q145: 'London' };
    eq("the printed place is not given the other's country", L.whereBorn(mith, sc()), 'Mardin Province, Turkey; also recorded: London, United Kingdom');
    eq("the UK list prints London", L.whereBorn(mith, sc('Q145')), 'London; also recorded: Mardin Province, Turkey');
    const two = w('Y', 'Mardin Province', ['Q145', 'Q43', 'Q30'], []); two[L.P.ELSE] = { Q145: 'London', Q30: 'Fresno' };
    eq('three countries: the list country first, the other two after', L.whereBorn(two, sc('Q30')), 'Fresno; also recorded: Mardin Province, Turkey; London, United Kingdom');
    // shipped data: every P.ELSE country is one the person is counted in, and is not the
    // country the printed place gives; the real Mohan row carries Lucknow
    const shipped = JSON.parse(readFileSync(new URL('./data/roots.json', import.meta.url))).people;
    const withElse = shipped.filter((p) => p[L.P.ELSE]);
    eq('shipped: some rows carry another birthplace', withElse.length >= 3, true);
    eq('shipped: each such country is one the person counts in', withElse.every((p) => Object.keys(p[L.P.ELSE]).every((c) => p[L.P.CS].includes(c))), true);
    eq('shipped: and never all of them', withElse.every((p) => Object.keys(p[L.P.ELSE]).length < p[L.P.CS].length), true);
    const realMohan = shipped.find((p) => p[0] === 'Q116795802');
    eq('shipped: Neal Mohan in the Indian list', realMohan && L.whereBorn(realMohan, { country: 'Q668', countryName: (q) => cn[q], stateName: (q) => sn[q] }), 'Lucknow; also recorded: Lafayette, Indiana');
  }
  eq('the US list still names Russia for a non-US birth', L.whereBorn(brin, sc('Q30')), 'Moscow, Russia');
  eq('no scope keeps the bare place (old callers)', L.lifeLine(tiger), 'b. 1975 · Cypress');
  // 3 people, not 1: index 0 is falsy, so a one-element list cannot tell a scope object
  // apart from an index and the guard reads as dead code.
  eq('.map(lifeLine) passes an index, not a scope', [tiger, brin, tiger].map(L.lifeLine),
    ['b. 1975 · Cypress', 'b. 1975 · Moscow', 'b. 1975 · Cypress']);
}

// --- born near (a synthetic gazetteer, out of order where order matters) -----------
{
  const nd = { a1: ['', 'Illinois', 'Massachusetts', 'Missouri', 'Lagos'], places: [
    ['Lagos', 'NG', 4, 6.45, 3.39],
    ['Springfield', 'US', 3, 37.22, -93.3],
    ['Springfield', 'US', 2, 42.1, -72.59],
    ['Springfield', 'US', 1, 39.8, -89.64],
    ['Springdale', 'US', 3, 36.19, -94.13],
    ['São Paulo', 'BR', 0, -23.55, -46.64, 'Sao Paulo'],
    ['Lagos', 'PT', 0, 37.1, -8.67],
  ] };
  const lab = (l) => l.map((pl) => L.placeLabel(nd, pl));
  eq('exact names first, in file order (biggest first)', lab(L.matchPlaces(nd, 'springfield')).slice(0, 3),
    ['Springfield, Missouri, United States', 'Springfield, Massachusetts, United States', 'Springfield, Illinois, United States']);
  eq('a prefix comes after every exact match', lab(L.matchPlaces(nd, 'spring')).at(-1), 'Springdale, Missouri, United States');
  eq('"town, ST" narrows by postal code', lab(L.matchPlaces(nd, 'springfield, il')), ['Springfield, Illinois, United States']);
  eq('"town, state" narrows by admin1 prefix', lab(L.matchPlaces(nd, 'Springfield, mass')), ['Springfield, Massachusetts, United States']);
  eq('"town, country" narrows by country name', lab(L.matchPlaces(nd, 'lagos, portugal')), ['Lagos, Portugal']);
  eq('"town, cc" narrows by country code, and a region named like its town is said once', lab(L.matchPlaces(nd, 'lagos, ng')), ['Lagos, Nigeria']);
  eq('accents fold, and the ascii name matches', [lab(L.matchPlaces(nd, 'sao paulo')), lab(L.matchPlaces(nd, 'SÃO'))], [['São Paulo, Brazil'], ['São Paulo, Brazil']]);
  const dc = { a1: ['', 'Washington, D.C.'], places: [['Washington, D.C.', 'US', 0, 38.9, -77.04], ['Washington', 'US', 1, 38.9, -77.03]] };
  const labDc = (l) => l.map((pl) => L.placeLabel(dc, pl));
  eq('a name with its own comma is typed whole', labDc(L.matchPlaces(dc, 'washington, d.c.'))[0], 'Washington, D.C., United States');
  eq('"DC" and "D.C." are the same postal code', labDc(L.matchPlaces(dc, 'washington, dc')), ['Washington, Washington, D.C., United States']);
  eq('nothing typed is nothing', L.matchPlaces(nd, '  '), []);
  eq('"town, usa" means the US', lab(L.matchPlaces(nd, 'springfield, usa')).length, 3);
  const gb = { a1: ['', 'Ontario', 'England'], places: [['London', 'CA', 1, 42.98, -81.25], ['London', 'GB', 2, 51.5, -0.13]] };
  eq('"town, uk" means Great Britain', L.matchPlaces(gb, 'london, uk').map((pl) => L.placeLabel(gb, pl)), ['London, England, United Kingdom']);
  eq('a region nothing has finds nothing', L.matchPlaces(gb, 'london, narnia'), []);
  // ø does not fold apart, so "tromso" matches Tromsø only by its ascii name, and must still
  // rank as an exact match ahead of a bigger place it merely prefixes.
  const no = { a1: [''], places: [['Tromsøya', 'NO', 0, 69.66, 18.94, 'Tromsoya'], ['Tromsø', 'NO', 0, 69.65, 18.96, 'Tromso']] };
  eq('an exact ascii name is an exact match', L.matchPlaces(no, 'tromso').map((pl) => pl[0]), ['Tromsø', 'Tromsøya']);
  // Other names (near.json's alt): "Bombay" and "München" found nothing, or Münchenstein.
  // alt rows are given out of file order on purpose, so the tier sort is what orders them.
  const an = { a1: ['', 'Oregon', 'Tamil Nadu', 'Bavaria', 'Maharashtra'], places: [
    ['Mumbai', 'IN', 4, 19.07, 72.88],
    ['Munich', 'DE', 3, 48.14, 11.58],
    ['Chennai', 'IN', 2, 13.09, 80.28],
    ['Münchenstein', 'CH', 0, 47.52, 7.62, 'Munchenstein'],
    ['Bombo', 'UG', 0, 0.58, 32.53],
    ['Madras', 'US', 1, 44.63, -121.13],
    ['Saint-Louis', 'SN', 0, 16.02, -16.49],
    // Wrocław's ascii spelling folds to 'wroclaw', its NAME to 'wrocław': the two part
    // company at the fifth letter, which is where its other name 'Wroclow' starts matching.
    ['Wrocław', 'PL', 0, 51.1, 17.03, 'Wroclaw'],
  ], alt: [[6, 'Ndar|Bombayville'], [2, 'Madras|Madraspatnam'], [1, 'München|Munchen|Monaco di Baviera'], [0, 'Bombay|Bombaim'], [7, 'Wroclow|Breslau']] };
  const labA = (q) => L.matchPlaces(an, q).map((pl) => pl[0]);
  eq('an other name finds its place', labA('bombay')[0], 'Mumbai');
  eq('an exact other name comes before a town it merely prefixes', labA('münchen'), ['Munich', 'Münchenstein']);
  eq('accents fold in other names too', labA('munchen')[0], 'Munich');
  eq('a town really called that comes before one only once called that', labA('madras'), ['Madras', 'Chennai']);
  eq('other-name prefixes come after name prefixes, in file order', labA('bomb'), ['Bombo', 'Mumbai', 'Saint-Louis']);
  eq('"town, country" narrows other names', [labA('madras, india'), labA('madras, or')], [['Chennai'], ['Madras']]);
  eq('no alt at all is the old gazetteer', L.matchPlaces({ ...an, alt: undefined }, 'bombay'), []);
  const aka = (q, name) => L.aliasOf(an, an.places.find((pl) => pl[0] === name), q);
  eq('the picker names the other name typed, as typed', [aka('Bombay', 'Mumbai'), aka('munchen', 'Munich'), aka('MÜNCHEN', 'Munich'), aka('monaco', 'Munich')],
    ['Bombay', 'Munchen', 'München', 'Monaco di Baviera']);
  // "mun" prefixes Munich AND its "Munchen": the town's own name is reason enough, say nothing.
  eq('no other name is shown when its own name matched', [aka('mun', 'Munich'), aka('mum', 'Mumbai'), aka('chennai', 'Chennai'), aka('munchenst', 'Münchenstein')], [null, null, null, null]);
  eq('a prefix shows the name it prefixes, and a qualifier is not part of it', [aka('bomb', 'Mumbai'), aka('madras, india', 'Chennai')], ['Bombay', 'Madras']);
  eq('a place with no other names has no alias', aka('bombo', 'Bombo'), null);
  // A picker runs on every keystroke, so every query is a prefix. An accented town's ascii
  // spelling is what an English keyboard types, and it is the town's OWN name -- saying
  // "also known as Wroclow" to someone typing Wrocław's normal English spelling is wrong.
  // Only the ascii arm can tell: at 'wrocl' the name itself no longer matches.
  eq('a prefix of the ascii spelling is the town itself, not an alias of it',
    [aka('Wroc', 'Wrocław'), aka('Wrocl', 'Wrocław'), aka('Wroclaw', 'Wrocław')], [null, null, null]);
  eq('a real other name still shows through', [aka('Bresl', 'Wrocław'), aka('wroclow', 'Wrocław')], ['Breslau', 'Wroclow']);
  eq('a label round-trips to its place', L.placeByLabel(nd, 'Springfield, Illinois, United States')?.[3], 39.8);
  eq('an unknown label is no place', L.placeByLabel(nd, 'Springfield, Narnia'), null);
  const born = { Q1: [37.5, -122.2], Q2: [37.44, -122.14], Q3: [38.58, -121.49], Q4: [37.77, -122.42] };
  const ps = [mk('Q1', 'Cy', '', 1, '', []), mk('Q2', 'Al', '', 1, '', []), mk('Q3', 'Bo', '', 1, '', []), mk('Q4', 'Di', '', 1, '', []), mk('Q9', 'No', '', 1, '', [])];
  const pa = [37.44, -122.14];
  eq('near: within the radius, nearest first, no point means never near', L.nearPeople(ps, born, pa, 50).map((x) => x.p[1]), ['Al', 'Cy', 'Di']);
  eq('near: a wider radius reaches further', L.nearPeople(ps, born, pa, 200).length, 4);
  eq('nearest outside any radius', L.nearest(ps, born, [30, -122])?.p[1], 'Al');
  const same = [['Q1', 'Bo'], ['Q3', 'Al'], ['Q2', 'Al']].map(([q, n]) => mk(q, n, '', 1, '', []));
  const sameBorn = { Q1: [10, 10], Q2: [10, 10], Q3: [10, 10] };
  eq('near: one birthplace orders by name, then QID', L.nearPeople(same, sameBorn, [10, 10], 1).map((x) => x.p[0]), ['Q2', 'Q3', 'Q1']);
  eq('nearest breaks a tie the way the list does', L.nearest(same, sameBorn, [20, 20])?.p[0], 'Q2');
  eq('the default radius is one the page offers', L.RADII.includes(L.DEFAULT_KM), true);
  eq('nearest to a birth point is who was born there', L.nearest(ps, born, [37.77, -122.42])?.p[1], 'Di');
  ok('distance: Palo Alto to SF is ~45 km', Math.abs(L.distKm(37.44, -122.14, 37.77, -122.42) - 44.5) < 2, L.distKm(37.44, -122.14, 37.77, -122.42));
  // On a sphere of the mean Earth radius, 6,371 km: a degree of latitude is 111.195 km,
  // and the far side of the globe is half its circumference.
  eq('distance: a degree, and the antipode', [L.distKm(10, 20, 11, 20), L.distKm(0, 0, 0, 180)].map((v) => +v.toFixed(3)), [111.195, 20015.087]);
  eq('km labels at 1 km', [L.kmLabel(0.99), L.kmLabel(1)], ['under 1 km', '1 km']);
  eq('near: the radius itself is in', L.nearPeople(ps, born, born[ps[0][0]], 0).length >= 1, true);
  eq('km labels', [L.kmLabel(0.3), L.kmLabel(44.6)], ['under 1 km', '45 km']);
  eq('near encodes and replaces the country', L.encodeState({ country: 'Q30', st: 'Q99', near: { label: 'Lagos, Portugal' }, km: 100, q: '', sort: 'known' }), '?near=Lagos%2C+Portugal&km=100');
  eq('default radius stays out of the url', L.encodeState({ near: { label: 'X' }, km: 50 }), '?near=X');
  const dn = L.decodeState('?c=Q668&near=Lagos%2C+Portugal&km=100', known);
  eq('near decodes and wins over a country', [dn.nearLabel, dn.km, dn.country], ['Lagos, Portugal', 100, null]);
  eq('an unoffered radius falls back', L.decodeState('?near=X&km=7', known).km, 50);
  eq('every offered radius decodes', [25, 50, 100, 200].map((k) => L.decodeState(`?near=X&km=${k}`, known).km), [25, 50, 100, 200]);
  eq('typed text is cut: a hometown at 120, a search at 80', [L.decodeState('?near=' + 'n'.repeat(130), known).nearLabel.length, L.decodeState('?q=' + 'q'.repeat(90), known).q.length], [120, 80]);
  const [x, y] = L.project(0, 0);
  eq('projection centre is the canvas centre', [Math.round(x), Math.round(y)], [480, 234]);
  // Equal Earth's published extents (Šavrič, Patterson & Jenny 2018): x 2.70663 at ±180°,
  // y 1.31731 at the poles, on a 960-wide canvas.
  eq('projection edges are the canvas edges', [L.project(180, 0)[0], L.project(-180, 0)[0], L.project(0, 90)[1], L.project(0, -90)[1]].map((v) => +v.toFixed(1)),
    [960, 0, 0, +(960 * 1.31731 / 2.70663).toFixed(1)]); // YMAX is published to 5 places: the pole is 0.009 px off
}

// --- US states (four people, out of order; one with two states, one US-born with none)
{
  const ps = [
    [...mk('S1', 'Cal One', '', 1950, 'Fresno', ['Q30']), 'w:a', ['Q99']].filter((_, i) => i !== 8),
    [...mk('S2', 'Two State', '', 1900, 'Navajo Nation', ['Q30']), 'w:b', ['Q1588', 'Q829']].filter((_, i) => i !== 8),
    [...mk('S3', 'No State', '', 1960, 'United States', ['Q30']), 'w:c', []].filter((_, i) => i !== 8),
    [...mk('S4', 'Abroad', '', 1970, 'Lyon', ['Q142']), 'w:d', []].filter((_, i) => i !== 8),
  ];
  eq('state field sits at P.ST', ps.map((p) => p[L.P.ST]), [['Q99'], ['Q1588', 'Q829'], [], []]);
  eq('state filter', names(L.filterPeople(ps, { country: 'Q30', st: 'Q99' })), ['Cal One']);
  eq('a person in two states is in both', [L.filterPeople(ps, { country: 'Q30', st: 'Q1588' }).length, L.filterPeople(ps, { country: 'Q30', st: 'Q829' }).length], [1, 1]);
  eq('a state without the US is ignored', L.filterPeople(ps, { country: 'Q142', st: 'Q99' }).length, 1);
  eq('state and query combine', L.filterPeople(ps, { country: 'Q30', st: 'Q99', q: 'two' }).length, 0);
  const ks = new Set(['Q99']);
  eq('state encodes under the US', L.encodeState({ country: 'Q30', st: 'Q99', q: '', sort: 'known' }), '?c=Q30&s=Q99');
  eq('state dropped without the US', L.encodeState({ country: 'Q668', st: 'Q99', q: '', sort: 'known' }), '?c=Q668');
  eq('state round-trips', L.decodeState('?c=Q30&s=Q99', known, ks).st, 'Q99');
  eq('unknown state ignored', L.decodeState('?c=Q30&s=Q1', known, ks).st, null);
  eq('state without the US ignored on decode', L.decodeState('?c=Q668&s=Q99', known, ks).st, null);
  const doc = { states: { us: 100, n: { CA: 40, NY: 10, TX: 30, WY: 3, ME: 12 } }, alt: { states: { us: 200, n: { CA: 20, NY: 60, TX: 40, WY: 1 } } } };
  const nm = new Map([['CA', 'California'], ['NY', 'New York'], ['TX', 'Texas'], ['ME', 'Maine']]);
  const o = L.overRepresentedStates(doc, nm);
  eq('states over-represented: ratio order, none-elsewhere first, under-min and under-1 dropped', o.map((x) => x.q), ['ME', 'CA', 'TX']);
  eq('state ratio is share of US-born over share', o[1].ratio, 4);
  eq('state names come from the outlines file', o[1].name, 'California');
}

// --- shares and over-representation (4 countries, out of order) -----------------------
eq('pct', [L.pct(98, 1789), L.pct(0, 10), L.pct(1, 5000), L.pct(5, 0)], ['5.5%', '0%', '<0.1%', '0%']);
eq('pct at the 0.05% edge', L.pct(1, 2000), '0.1%');
eq('pct of an eighth', L.pct(1, 8), '12.5%');
{
  const doc = {
    people: { length: 100 },
    countries: [{ q: 'US', name: 'US', n: 60 }, { q: 'DE', name: 'DE', n: 10 }, { q: 'AT', name: 'AT', n: 12 }, { q: 'XX', name: 'XX', n: 3 }, { q: 'NO', name: 'NO', n: 15 }],
    alt: { people: 1000, n: { US: 800, DE: 20, AT: 60, XX: 1 } },
  };
  const o = L.overRepresented(doc);
  eq('over-represented: ratio order, none-elsewhere first, under-min and under-1 dropped', o.map((x) => x.q), ['NO', 'DE', 'AT']);
  eq('ratio is share over share', o[1].ratio, 5);
  eq('ratio labels', [L.ratioLabel(Infinity, 'worked'), L.ratioLabel(2)], ['(none who worked here)', '2.0×']);
  eq('top cuts', L.overRepresented(doc, { top: 1 }).length, 1);
  eq('nobody there is an infinite ratio', o[0].ratio, Infinity);
  eq('exactly the same share is not over', L.overRepresented({ people: { length: 100 }, countries: [{ q: 'A', name: 'A', n: 10 }, { q: 'B', name: 'B', n: 11 }], alt: { people: 100, n: { A: 10, B: 10 } } }).map((x) => x.q), ['B']);
  eq('five at most by default', L.overRepresented({ people: { length: 100 },
    countries: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((q, i) => ({ q, name: q, n: 10 + i })), alt: { people: 100, n: { A: 10, B: 1, C: 1, D: 1, E: 1, F: 1, G: 1 } } }).map((x) => x.q),
    ['G', 'F', 'E', 'D', 'C']);
  eq('equal ratios: more people first, then by name', L.overRepresented({ people: { length: 100 },
    countries: [{ q: 'Z', name: 'Zed', n: 20 }, { q: 'Y', name: 'Bee', n: 10 }, { q: 'X', name: 'Ay', n: 10 }], alt: { people: 100, n: { Z: 10, Y: 5, X: 5 } } }).map((x) => x.q),
    ['Z', 'X', 'Y']);
  eq('under ten people is noise', L.overRepresented({ people: { length: 100 }, countries: [{ q: 'A', name: 'A', n: 9 }, { q: 'B', name: 'B', n: 10 }], alt: { people: 100, n: {} } }).map((x) => x.q), ['B']);
}

// --- the shipped data ---------------------------------------------------------------
const here = fileURLToPath(new URL('.', import.meta.url));
const D = JSON.parse(readFileSync(here + 'data/roots.json', 'utf8'));
const F = JSON.parse(readFileSync(here + 'data/faculty.json', 'utf8'));
ok('thousands of people', D.people.length > 4500, D.people.length);
ok('over 100 countries', D.countries.length > 100);
eq('counts.people matches the list', D.counts.people, D.people.length);
const byQ = new Map(D.countries.map((c) => [c.q, c]));
let sumOk = true;
for (const c of D.countries) if (L.filterPeople(D.people, { country: c.q }).length !== c.n) sumOk = false;
ok('every country count equals its people', sumOk);
ok('every person has at least one known country', D.people.every((p) => p[5].length >= 1 && p[5].every((c) => byQ.has(c))));
ok('every person has a name and a url', D.people.every((p) => p[1] && /^(w:|https:\/\/www\.wikidata\.org\/wiki\/Q)/.test(p[8])));
ok('ids are unique', new Set(D.people.map((p) => p[0])).size === D.people.length);
{
  // On the real data: a search for any country or state name finds everyone born there,
  // as the everywhere list labels them. 4 of 74 for "Ohio" before the names were searched.
  const nm = { countryName: (q) => byQ.get(q)?.name, stateName: (q) => D.states.names?.[q] };
  const short = [];
  for (const c of D.countries) {
    const got = L.filterPeople(D.people, { q: c.name, ...nm }).filter((p) => p[5].includes(c.q)).length;
    if (got !== c.n) short.push(`${c.name} ${got}/${c.n}`);
  }
  for (const [s, name] of Object.entries(D.states.names || {})) {
    const want = L.filterPeople(D.people, { country: L.US, st: s }).length;
    const got = L.filterPeople(D.people, { country: L.US, q: name, ...nm }).filter((p) => p[9].includes(s)).length;
    if (got !== want) short.push(`${name} ${got}/${want}`);
  }
  ok('every country and state name finds everyone born there', short.length === 0, short.slice(0, 5).join(', '));
  ok('the state names are there to search', Object.keys(D.states.names || {}).length >= 51, Object.keys(D.states.names || {}).length);
  const ohio = L.filterPeople(D.people, { q: 'ohio', ...nm }).length;
  ok('"ohio" finds more than its raw birthplaces', ohio > 4 * L.filterPeople(D.people, { q: 'ohio' }).length, ohio);
}
// The default sort reads P.SL. A fetch that drops ?sl ships every count as 0 (or missing),
// and "Best known first" then quietly becomes A-Z: nothing throws.
for (const [name, X] of [['studied', D], ['worked', F]]) {
  ok(`${name}: every person carries a whole sitelink count`, X.people.every((p) => Number.isInteger(p[L.P.SL]) && p[L.P.SL] >= 0));
  // ~13% are Wikidata-only items and truly have 0; an English Wikipedia article is itself a sitelink.
  ok(`${name}: everyone on English Wikipedia has a sitelink`, X.people.every((p) => !L.isWikipedia(p[L.P.URL]) || p[L.P.SL] >= 1));
}
{ // Who opens India's list: the best known person must out-link the oldest.
  const india = L.filterPeople(D.people, { country: 'Q668' });
  const top = L.sortPeople(india)[0], oldest = L.sortPeople(india, 'old')[0];
  ok('India opens on someone well known', top[L.P.SL] >= 30 && top[L.P.SL] > oldest[L.P.SL], `${top[1]} ${top[L.P.SL]} vs ${oldest[1]} ${oldest[L.P.SL]}`);
}
// Wikidata gives some birthplaces as the building: JFK and Hoover opened the default list
// "b. 1917 · John Fitzgerald Kennedy National Historic Site". build.py puts the town first.
{
  // (Shipped data only: publish.sh runs this from .publish/, where data/*.raw.json is absent.)
  const at = (q) => (D.people.find((p) => p[0] === q) || [])[L.P.PLACE];
  eq('JFK was born in Brookline', at('Q9696'), 'Brookline (John Fitzgerald Kennedy National Historic Site)');
  eq('Hoover was born in West Branch', at('Q35236'), 'West Branch (Herbert Hoover National Historic Site)');
  eq('Romney was born in Detroit', at('Q4496'), 'Detroit (Harper University Hospital)');
  // Names Wikidata keeps only in "mul" came back as bare QIDs: Sunak was dropped as
  // unlabelled, Castro shipped as "b. 1974 · Q975". fetch.py's fill_mul fixes both.
  eq('Rishi Sunak is listed, born in Southampton', at('Q20055561'), 'City of Southampton (Southampton General Hospital)');
  eq('Joaquin Castro was born in San Antonio', at('Q1167934'), 'San Antonio');
  ok('searching a venue town finds who was born in its building',
    L.filterPeople(D.people, { q: 'brookline' }).some((p) => p[0] === 'Q9696'));
  for (const [name, X] of [['studied', D], ['worked', F]]) {
    const bare = X.people.filter((p) => /National Historic Site|Hospital|Medical Center|Air Force Base/.test(p[L.P.PLACE]) && !/^[^(]+ \(.+\)$/.test(p[L.P.PLACE]));
    eq(`${name}: no birthplace is a bare building`, bare.map((p) => `${p[1]}: ${p[L.P.PLACE]}`), []);
    ok(`${name}: no birthplace label is a bare QID`, !X.people.some((p) => /^Q\d+$|\(Q\d+\)$/.test(p[L.P.PLACE] || '')));
  }
}
const [vw, vh] = D.view;
ok('points sit inside the map', D.people.every((p) => p[6] == null || (p[6] >= 0 && p[6] <= vw && p[7] >= 0 && p[7] <= vh)));
eq('US is the biggest', D.countries[0].name, 'United States');
ok('historical states folded: no Pahlavi/Qajar Iran, German Reich, Qing', !D.countries.some((c) => /Pahlavi|Qajar|German Reich|Qing|Ming|Ohio/.test(c.name)));
// A colony's birthplace item names the empire as its country: 7 born in "British Hong Kong"
// (Regina Ip, Victor and Richard Li) were counted under the United Kingdom, 18 born in
// "Hong Kong" under China. build.py's PLACE_ALIAS files them by the place.
for (const [name, X] of [['studied', D], ['worked', F]]) {
  for (const [place, want] of [[/Hong Kong/, 'Q148'], [/^(Colony of )?Singapore$/, 'Q334']]) {
    const off = X.people.filter((p) => place.test(p[L.P.PLACE] || '') && p[5].join() !== want);
    eq(`${name}: everyone born in ${place.source} is filed under ${want} alone`, off.map((p) => `${p[1]}: ${p[L.P.PLACE]} -> ${p[5]}`), []);
  }
}
// A historical state with no outline is kept only when it is all Wikidata knows: the
// birthplace IS the state ("b. 1974 · Soviet Union"). Two born in Tanganyika Territory sat
// under "British Empire" and Jens Norskov (born "Denmark") under a separate "Kingdom of
// Denmark", unseen by anyone choosing Tanzania or Denmark. Bengal Presidency is the one
// region named that is now split (India and Bangladesh), so it stays.
{
  const SPLIT = new Set(['Bengal Presidency']);
  const HIST = new Set(['Q15180', 'Q34266', 'Q8680', 'Q129286', 'Q13426199', 'Q33946', 'Q756617']);
  for (const [name, X] of [['studied', D], ['worked', F]]) {
    const hist = new Map(X.countries.filter((c) => !c.d && (!c.iso || HIST.has(c.q))).map((c) => [c.q, c.name]));
    const off = X.people.filter((p) => p[5].some((c) => hist.has(c)) && !p[5].some((c) => hist.get(c) === p[L.P.PLACE]) && !SPLIT.has(p[L.P.PLACE]));
    eq(`${name}: no one born in a modern country's place is filed under a historical state`, off.map((p) => `${p[1]}: ${p[L.P.PLACE]} -> ${p[5].map((c) => hist.get(c) || c)}`), []);
  }
  const under = (X, who) => ((X.people.find((p) => p[1] === who) || [])[5] || []).join();
  eq('Tanganyika Territory is filed under Tanzania', under(D, 'Simon Mbilinyi'), 'Q924');
  eq('Jens Norskov (born "Denmark") is filed under Denmark', under(F, 'Jens Kehlet Nørskov'), 'Q35');
}
eq('Regina Ip (born in British Hong Kong) is filed under China', (D.people.find((p) => p[0] === 'Q50835') || [])[5], ['Q148']);
ok('Iran is on the map', byQ.get('Q794') && byQ.get('Q794').d);
ok('Singapore is listed though off the 110m map', byQ.get('Q334') && !byQ.get('Q334').d && L.centroid(D.people, 'Q334'));
// A projection check with a known city: Palo Alto must land in California, west of the
// map's middle and in the northern half.
{
  const pa = D.people.filter((p) => p[4] === 'Palo Alto' && p[6] != null)[0];
  ok('Palo Alto projects into western North America', pa && pa[6] > vw * 0.1 && pa[6] < vw * 0.3 && pa[7] < vh * 0.4, JSON.stringify(pa && [pa[6], pa[7]]));
  const tokyo = D.people.filter((p) => p[4] === 'Tokyo' && p[6] != null)[0];
  ok('Tokyo projects east of Palo Alto and into Asia', tokyo && tokyo[6] > vw * 0.8, JSON.stringify(tokyo && [tokyo[6], tokyo[7]]));
}
eq('every person links to Wikidata or Wikipedia', D.people.filter((p) => !/^(https:\/\/www\.wikidata\.org\/wiki\/Q\d+|w:.+)$/.test(p[L.P.URL])).length, 0);
ok('every mapped country path is a closed path', D.countries.every((c) => c.d == null || /^M[\d.,L-]+Z/.test(c.d)));

// --- US states in the shipped data -----------------------------------------------------
const U = JSON.parse(readFileSync(here + 'data/us-states.json', 'utf8'));
const stNames = new Map(U.states.map((s) => [s.q, s.name]));
eq('50 states and D.C. outlined', U.states.length, 51);
ok('every state outline is a closed path inside its box', U.states.every((s) => /^(M[\d.,L-]+Z)+$/.test(s.d)
  && s.d.match(/-?[\d.]+/g).every((v, i) => +v >= U.view[i % 2] && +v <= U.view[i % 2] + U.view[2 + (i % 2)])));
for (const [name, X] of [['studied', D], ['worked', F]]) {
  let stOk = true;
  for (const [q, n] of Object.entries(X.states.n)) if (L.filterPeople(X.people, { country: L.US, st: q }).length !== n) stOk = false;
  ok(`${name}: every state count equals its people`, stOk);
  ok(`${name}: every state is a known outline`, Object.keys(X.states.n).every((q) => stNames.has(q)));
  ok(`${name}: only people counted in the US have a state`, X.people.every((p) => !p[9].length || p[5].includes(L.US)));
  eq(`${name}: states.us is the US count`, X.states.us, X.countries.find((c) => c.q === L.US).n);
  eq(`${name}: with_state counts people with one`, X.states.with_state, X.people.filter((p) => p[9].length).length);
  // Measured 2026-10-26: 98.1% of the US-born studied, 97.4% worked. A refetch that drops
  // below 95% has lost the P131 walk, not found a lot of unplaced people.
  ok(`${name}: over 95% of the US-born have a state`, X.states.with_state / X.states.us > 0.95, X.states.with_state / X.states.us);
}
eq('each file carries the other file\'s state counts', [D.alt.states, F.alt.states], [F.states, D.states]);
{
  const pa = D.people.find((p) => p[4] === 'Palo Alto');
  eq('Palo Alto is in California', pa && pa[9], ['Q99']);
}
// The finding, measured 2026-10-26: California is a third of the US-born who studied
// here but a seventh of those who worked here; New York is the reverse.
// Ranked, not just ratio > 1: 2026-11-14's +206 people put five small states above it (6th).
ok('California is over-represented among the US-born who studied here', L.overRepresentedStates(D, stNames, { top: 99 }).some((x) => x.q === 'Q99' && x.ratio > 2));
ok('New York is over-represented among the US-born who worked here', L.overRepresentedStates(F, stNames, { top: 20 }).some((x) => x.q === 'Q1384'));

// --- the worked-here view, and the cross-links between the two files -------------------
ok('worked view: over a thousand people', F.people.length > 1000, F.people.length);
eq('views are labelled', [D.view_name, F.view_name], ['studied', 'worked']);
eq('worked view counts.people matches the list', F.counts.people, F.people.length);
{
  let fOk = true;
  for (const c of F.countries) if (L.filterPeople(F.people, { country: c.q }).length !== c.n) fOk = false;
  ok('worked view: every country count equals its people', fOk);
}
eq('each file carries the other file\'s total', [D.alt.people, F.alt.people], [F.people.length, D.people.length]);
ok('each file carries the other file\'s counts exactly',
  F.countries.every((c) => D.alt.n[c.q] === c.n) && D.countries.every((c) => F.alt.n[c.q] === c.n)
  && Object.keys(D.alt.n).length === F.countries.length && Object.keys(F.alt.n).length === D.countries.length);
eq('both views share one map', F.view, D.view);
// The finding the view exists to show, measured 2026-10-26: those who worked here were
// born abroad far more often than those who studied here, Germany most of all.
ok('worked view is less American than the studied view', F.countries[0].n / F.people.length < D.countries[0].n / D.people.length - 0.1);
ok('Germany is over-represented among those who worked here', L.overRepresented(F, { top: 99 }).some((x) => x.q === 'Q183' && x.ratio > 2));

// --- the shipped gazetteer ------------------------------------------------------------
{
  const N = JSON.parse(readFileSync(here + 'data/near.json', 'utf8'));
  eq('near.json counts its places', N.counts.places, N.places.length);
  eq('near.json counts its birth points', N.counts.born, Object.keys(N.born).length);
  eq('eight places at most for a typed town', L.matchPlaces(N, 'san').length, 8);
  eq('near.json counts its other-named places', N.counts.alt, N.alt.length);
  // The ascii fall-through above, over the whole gazetteer rather than one fixture: a row
  // whose ascii spelling folds differently from its name (Ürümqi/UEruemqi, Köln/Koeln,
  // Zürich/Zuerich) is reachable only by typing the ascii form, and 38 of them have an other
  // name that the same keystrokes match. The count floor is here so that a refetch which
  // dropped the ascii column would red rather than make this vacuous.
  let asciiRows = 0;
  const asciiAliased = [];
  for (const [i] of N.alt) {
    const pl = N.places[i], a = pl[L.N.ASCII];
    if (!a || L.fold(a) === L.fold(pl[L.N.NAME])) continue;
    asciiRows++;
    for (let k = 2; k <= a.length; k++) {
      const q = a.slice(0, k);
      if (L.fold(pl[L.N.NAME]).startsWith(L.fold(q))) continue;
      const al = L.aliasOf(N, pl, q);
      if (al !== null) asciiAliased.push([pl[L.N.NAME], q, al]);
    }
  }
  ok('the ascii-spelling rows are actually there to sweep', asciiRows >= 100, `${asciiRows} rows`);
  eq('typing a town\u2019s ascii spelling never reads as an alias of it', asciiAliased.slice(0, 3), []);
  ok('other names join their places (a few may not, after a GeoNames refetch)', N.alt.length > 5000 && N.counts.alt_unjoined < N.alt.length / 100,
    `${N.alt.length} joined, ${N.counts.alt_unjoined} not`);
  // What a visitor types, and the town GeoNames files it under. Checked by hand 2026-12-07:
  // every one of these found nothing, or a different town, before alt existed.
  const known = { Bombay: 'Mumbai', Saigon: 'Ho Chi Minh City', 'München': 'Munich', Peking: 'Beijing', Leningrad: 'Saint Petersburg',
    Rangoon: 'Yangon', Praha: 'Prague', Lisboa: 'Lisbon', Bangalore: 'Bengaluru', Madras: 'Chennai', Calcutta: 'Kolkata', Kiev: 'Kyiv', '北京': 'Beijing' };
  const wrong = Object.entries(known).filter(([typed, town]) => !L.matchPlaces(N, typed).slice(0, 3).some((pl) => pl[L.N.NAME] === town));
  ok(`shipped: an old or local name finds its town in the top 3 (${Object.keys(known).length} names)`, !wrong.length, wrong.map(([t]) => t).join(', '));
  ok('shipped: "München" offers Munich before Münchenstein', L.placeLabel(N, L.matchPlaces(N, 'München')[0]) === 'Munich, Bavaria, Germany');
  // An other name must never push aside a town that is really called that: typing a place's
  // own name still puts a place of that name first.
  const own = N.places.filter((pl, i) => i % 97 === 0 && !pl[L.N.NAME].includes(','));
  const pushed = own.filter((pl) => { const f = L.matchPlaces(N, pl[L.N.NAME])[0];
    return !f || (L.fold(f[L.N.NAME]) !== L.fold(pl[L.N.NAME]) && L.fold(f[L.N.ASCII] || '') !== L.fold(pl[L.N.NAME])); });
  ok(`shipped: typing a town's own name puts that name first (${own.length} towns)`, own.length > 500 && !pushed.length, pushed.slice(0, 4).map((pl) => pl[0]).join('; '));
  // What fetch_places.alt_names() promises to have dropped.
  const junk = N.alt.flatMap(([i, names]) => names.split('|').filter((a) => {
    const pl = N.places[i], k = L.fold(a);
    return k === L.fold(pl[L.N.NAME]) || k === L.fold(pl[L.N.ASCII] || '') || /\d/.test(a) || (a === a.toLowerCase() && a !== a.toUpperCase()) || (a === a.toUpperCase() && a.length <= 5 && /\p{L}/u.test(a) && a.toLowerCase() !== a);
  }));
  ok('shipped: no other name is its own name, a code, a number or a lowercase romanisation', !junk.length, junk.slice(0, 5).join(', '));

  // "The nearest, 140 km away:" names one person; widen the radius to 140 km and the list
  // must start with that same person.
  const sample = N.places.filter((_, i) => i % 53 === 0);
  const disagree = sample.filter((pl) => { const at = [pl[L.N.LAT], pl[L.N.LON]], b = L.nearest(D.people, N.born, at);
    return b && L.nearPeople(D.people, N.born, at, b.d + 1e-9)[0].p !== b.p; }).length;
  eq(`shipped: the nearest is who the widened list starts with (${sample.length} towns)`, disagree, 0);
  // The hometown marker is drawn with the page's project(); everyone's dot was drawn by
  // build.py's (P.X, P.Y, to 0.1 px from birth points kept to 0.01°). They must agree, or the
  // marker sits beside the town's own dots. Measured 2026-10-27: 0.066 px at worst over 4,787.
  let worstPx = 0, both = 0;
  for (const p of D.people) {
    const b = N.born[p[L.P.Q]];
    if (!b || p[L.P.X] == null) continue;
    both++;
    const [x, y] = L.project(b[1], b[0]);
    worstPx = Math.max(worstPx, Math.abs(x - p[L.P.X]), Math.abs(y - p[L.P.Y]));
  }
  ok('the marker lands on build.py\'s dots (0.1 px, 4,000+ people)', both > 4000 && worstPx < 0.1, `${both} people, ${worstPx} px`);
  // Everyone drawn as a dot on the map has a birth point, and nobody else does.
  const dotted = new Set([...D.people, ...F.people].filter((p) => p[L.P.X] != null).map((p) => p[L.P.Q]));
  ok('a birth point only for people with a map dot, less the vague ones', dotted.size === N.counts.born + N.counts.vague && Object.keys(N.born).every((q) => dotted.has(q)), `${dotted.size} vs ${N.counts.born}+${N.counts.vague}`);
  // A building birthplace is shown "West Branch (Herbert Hoover National Historic Site)";
  // typing the town must reach that person, and typing the building ("Fort Sill") still must.
  const towns = new Set(Object.values(JSON.parse(readFileSync(here + '../data/venues.raw.json', 'utf8')).places));
  const venued = [...D.people, ...F.people].filter((p) => / \(.+\)$/.test(p[L.P.PLACE] || '') && towns.has(p[L.P.PLACE].replace(/ \(.+\)$/, '')) && N.born[p[L.P.Q]]);
  const reaches = (typed, p) => L.matchPlaces(N, typed).some((pl) =>
    L.nearPeople([p], N.born, [pl[L.N.LAT], pl[L.N.LON]], 25).length);
  const lost = venued.filter((p) => !reaches(p[L.P.PLACE].replace(/ \(.+\)$/, ''), p) || !reaches(p[L.P.PLACE].match(/\((.+)\)$/)[1], p));
  ok('every "Town (building)" birthplace is reached by typing the town or the building', venued.length > 15 && !lost.length, `${venued.length} venued; lost ${lost.slice(0, 4).map((p) => p[L.P.PLACE]).join('; ')}`);
  const wb = L.matchPlaces(N, 'west branch')[0];
  ok('"West Branch" finds Herbert Hoover', wb && L.nearPeople(D.people, N.born, [wb[L.N.LAT], wb[L.N.LON]], 25).some((x) => x.p[L.P.NAME] === 'Herbert Hoover'));
  // "Austria" and "California" are points at their middle: never near anything.
  const vagueQ = D.people.filter((p) => p[L.P.PLACE] === 'Austria' || p[L.P.PLACE] === 'California');
  ok('a whole country or state as birthplace has no birth point', vagueQ.length > 5 && vagueQ.every((p) => !N.born[p[L.P.Q]]), vagueQ.length);
  ok('Singapore (a city-state) keeps its birth points', D.people.some((p) => p[L.P.PLACE] === 'Singapore' && N.born[p[L.P.Q]]));
  // The point of shipping birthplaces in the gazetteer: every one of them can be typed,
  // and typing it finds the person born there.
  let miss = [], tried = 0;
  for (const p of D.people) {
    const b = N.born[p[L.P.Q]];
    if (!b || !p[L.P.PLACE] || /^Q\d+$/.test(p[L.P.PLACE]) || tried >= 400) continue;
    tried++;
    const hit = L.matchPlaces(N, p[L.P.PLACE], 1000).some((pl) => L.distKm(pl[L.N.LAT], pl[L.N.LON], b[0], b[1]) <= 25);
    if (!hit) miss.push(p[L.P.PLACE]);
  }
  ok('400 birthplace labels each find a place within 25 km of the birth point', tried === 400 && !miss.length, miss.slice(0, 5).join('; '));
  const pa = L.matchPlaces(N, 'palo alto')[0];
  eq('Palo Alto is in California', L.placeLabel(N, pa), 'Palo Alto, California, United States');
  ok('dozens were born within 25 km of Palo Alto', L.nearPeople(D.people, N.born, [pa[L.N.LAT], pa[L.N.LON]], 25).length > 30);
  const sf = L.matchPlaces(N, 'springfield, il');
  eq('"springfield, il" puts Illinois first', L.placeLabel(N, sf[0]), 'Springfield, Illinois, United States');
  eq('a real label round-trips', L.placeByLabel(N, L.placeLabel(N, sf[0])), sf[0]);
  // Two towns, one label: six places are "Pudur, Tamil Nadu, India" (they fold alike), and
  // placeByLabel folds and takes the FIRST match -- so a ?near= link written for the second
  // used to reopen on the first, up to 1,718 km away. build.py's hints() gives the smaller
  // of each colliding group a bigger neighbour's name; the biggest keeps the bare label.
  { const labels = N.places.map((pl) => L.fold(L.placeLabel(N, pl)));
    // Set, not labels.indexOf inside a filter: indexOf rescans from the front for every
    // row, so over the shipped 70,694 places that one line was 4.11s of this suite's 8.06s
    // (profiled 2026-12-03, node --cpu-prof: this block was 62.9% of all self time). It is
    // the same array -- filter keeps the rows whose first occurrence is earlier, which is
    // exactly "already seen" -- verified on the shipped data AND on a constructed list with
    // real duplicates, since both sides return [] here and two empty arrays would have
    // agreed for the wrong reason. Cost matters beyond the wall clock: mutation runs the
    // suite once per mutant, and at 8s roots-logic.js could not finish inside mutwatch's
    // 1800s cap, so it carried NO score at all rather than a low one.
    const seen = new Set(), dup = [];
    for (const l of labels) { if (seen.has(l)) dup.push(l); else seen.add(l); }
    eq('shipped: no two places share a label', [dup.length, dup.slice(0, 3)], [0, []]);
    const hinted = N.places.filter((pl) => pl[L.N.HINT]);
    ok('shipped: enough places are hinted for the checks above to mean something',
      hinted.length >= 200, hinted.length);
    // Every hinted row must still round-trip: this is the whole point of the change.
    const off = hinted.filter((pl) => L.placeByLabel(N, L.placeLabel(N, pl)) !== pl);
    eq('shipped: every hinted place round-trips through its own label', off.length, 0);
    const pudur = N.places.filter((pl) => L.fold(pl[L.N.NAME]) === 'pudur' && N.a1[pl[L.N.A1]] === 'Tamil Nadu');
    eq('shipped: six Pudurs, six different labels', [pudur.length, new Set(pudur.map((pl) => L.placeLabel(N, pl))).size], [6, 6]);
    // HINT is index 6, so a row with a hint but no ascii must carry an empty ASCII slot --
    // otherwise the hint lands on N.ASCII and the page reads it as an alternate name.
    eq('shipped: a hint never sits in the ascii slot', hinted.filter((pl) => typeof pl[L.N.ASCII] !== 'string').length, 0);
    ok('shipped: a hint is a real place of the same country',
      hinted.every((pl) => N.places.some((o) => o[L.N.NAME] === pl[L.N.HINT] && o[L.N.CC] === pl[L.N.CC])), true);
    // placeByLabel strips "(near X)" off the search term; this is the premise that makes
    // that safe. Real names do carry parentheses ("Halle (Saale)", "Frankfurt (Oder)"), but
    // none carries "(near ", so the strip cannot eat part of a real name. A round-trip test
    // over those names is NOT kept here: it could not be made to red (2026-11-22, four
    // mutations tried, including truncating the search term to three characters), because
    // placeByLabel re-compares the whole label over a loose prefix search, so over-stripping
    // the term is harmless by construction. Under-stripping was the bug, and the hinted
    // round-trip check above is what catches that.
    eq('shipped: no real name contains "(near "', N.places.filter((pl) => /\(near /i.test(pl[L.N.NAME])).length, 0);
  }
  // The measured claim the feature rests on (2026-10-26): a radius finds people a label
  // search does not. Lagos, Portugal-sized towns aside, a town nobody was born in by name
  // still has neighbours.
  const town = L.matchPlaces(N, 'menlo park, california')[0];
  const byLabel = L.filterPeople(D.people, { q: 'menlo park' }).length;
  const byRadius = L.nearPeople(D.people, N.born, [town[L.N.LAT], town[L.N.LON]], 25).length;
  ok('within 25 km of Menlo Park finds more than its label does', byRadius > byLabel * 3, `${byRadius} vs ${byLabel}`);
}

// --- where, on the shipped data: every list of everyone can say where ------------
for (const [nm, doc] of [['studied', D], ['worked', F]]) {
  const names = new Map(doc.countries.map((c) => [c.q, c.name]));
  const sc = { country: null, st: null, countryName: (q) => names.get(q), stateName: (q) => doc.states.names[q] };
  const unnamed = doc.people.filter((p) => (p[L.P.ST] || []).some((q) => !doc.states.names[q])).length;
  eq(`${nm}: every state a person carries has a name`, unnamed, 0);
  // A person's line names their state or country unless the place already is it.
  const silent = doc.people.filter((p) => L.whereBorn(p, sc) === p[L.P.PLACE] &&
    ![...(p[L.P.CS] || []).map((q) => names.get(q)), ...(p[L.P.ST] || []).map((q) => doc.states.names[q])]
      .some((x) => x && p[L.P.PLACE].toLowerCase().endsWith(x.toLowerCase())));
  ok(`${nm}: every everyone-line says its country or state`, silent.length === 0, silent.slice(0, 3).map((p) => p[L.P.PLACE]).join('; '));
}
{
  const names = new Map(D.countries.map((c) => [c.q, c.name]));
  const sc = { country: null, st: null, countryName: (q) => names.get(q), stateName: (q) => D.states.names[q] };
  const tw = D.people.find((p) => p[L.P.NAME] === 'Tiger Woods');
  eq('Tiger Woods reads as Cypress, California, not Cyprus', tw && L.whereBorn(tw, sc), 'Cypress, California');
  const sb = D.people.find((p) => p[L.P.NAME] === 'Sergey Brin');
  eq('Sergey Brin reads as Moscow, Russia', sb && L.whereBorn(sb, sc), 'Moscow, Russia');
}

// --- Nobel Prizes ---------------------------------------------------------------------
// The search box suggests "Nobel". By description alone it found 8 of the 22 laureates who
// studied here and 10 of the 45 who worked here: the prize is P166 on Wikidata, not prose.
{
  const row = mk('Q9', 'Pat Doe', 'American chemist', 1941, 'Philadelphia', ['Q30']);
  row[10] = 3; row[L.P.HONOURS] = 'Nobel Prize in Chemistry 2001, 2022';
  eq('P.NOBEL is the optional last field', L.P.HONOURS, 11);
  eq('"nobel" finds a laureate whose description does not say so', L.filterPeople([row], { q: 'nobel' }).length, 1);
  eq('the prize\'s field is searchable', L.filterPeople([row], { q: 'nobel chemistry 2022' }).length, 1);
  eq('a row with no prize field still searches', L.filterPeople([mk('Q8', 'Al', 'physicist', 1, 'X', ['Q30'])], { q: 'nobel' }).length, 0);
  // The raw extract sits beside site/ in the project, not in a staged or deployed copy: there
  // the laureates are the rows that carry a prize, and publish.sh has already run this suite
  // against the extract in the working tree before it stages anything.
  const awPath = here + '../data/awards.raw.json';
  const aw = existsSync(awPath) ? JSON.parse(readFileSync(awPath, 'utf8')) : null;
  if (!aw) console.log('note: data/awards.raw.json not beside this copy; laureates read from the shipped rows');
  for (const [name, X] of [['studied', D], ['worked', F]]) {
    const laureates = X.people.filter((p) => (aw ? aw.people[p[L.P.Q]] : p[L.P.HONOURS]));
    ok(`${name}: laureates in the extract are in the view`, laureates.length >= (name === 'studied' ? 20 : 40), laureates.length);
    const unmarked = laureates.filter((p) => !/^Nobel (Prize in [A-Z]|Peace Prize)/.test(p[L.P.HONOURS] || ''));
    ok(`${name}: every laureate carries the prize`, !unmarked.length, unmarked.slice(0, 3).map((p) => p[L.P.NAME]).join(', '));
    // Medals also come from data/medals.raw.json; a copy without it (the staged one reads the
    // MAIN checkout's data/, which lags until landed) cannot say who else is honoured.
    const mdx = existsSync(here + '../data/medals.raw.json') ? JSON.parse(readFileSync(here + '../data/medals.raw.json', 'utf8')).people : null;
    if (aw && aw.honours && mdx) ok(`${name}: only laureates and the otherwise honoured carry the field`, X.people.every((p) => !!p[L.P.HONOURS] === !!(aw.people[p[L.P.Q]] || (aw.honours[p[L.P.Q]] || []).length || (mdx[p[L.P.Q]] || []).length)));
    const found = new Set(L.filterPeople(X.people, { q: 'nobel' }).map((p) => p[L.P.Q]));
    const missed = laureates.filter((p) => !found.has(p[L.P.Q]));
    ok(`${name}: "nobel" finds every laureate`, !missed.length, `${missed.length} missed: ${missed.slice(0, 3).map((p) => p[L.P.NAME]).join(', ')}`);
  }
  const lp = F.people.find((p) => p[L.P.NAME] === 'Linus Pauling');
  eq('two different prizes read as two clauses', lp && lp[L.P.HONOURS], 'Nobel Prize in Chemistry 1954; Nobel Peace Prize 1962');
  const ks = D.people.find((p) => p[L.P.NAME] === 'Karl Barry Sharpless');
  eq('one prize twice reads as one clause, two years', ks && ks[L.P.HONOURS], 'Nobel Prize in Chemistry 2001, 2022');
  const peace = L.filterPeople(F.people, { q: 'nobel peace' }).filter((p) => p[L.P.HONOURS]);
  ok('"nobel peace" finds Pauling, and no laureate without that prize', peace.some((p) => p[L.P.NAME] === 'Linus Pauling') && peace.every((p) => p[L.P.HONOURS].includes('Peace Prize')), peace.map((p) => p[L.P.NAME]).join(', '));
}

// --- Olympic medals and other honours -------------------------------------------------
// Searching "Olympic" found 19 of the 64 medallists in the extracts: descriptions say
// "American swimmer". A medal is a qualifier on P1344 "participant in <event>", read into
// awards.raw.json's "honours" with the Turing Award, Fields Medal and Pulitzer categories.
{
  const awPath = here + '../data/awards.raw.json';
  // .publish resolves ../data into the MAIN checkout, whose extract may predate "honours":
  // an extract without it is no extract here, and the shipped rows are read instead.
  const raw = existsSync(awPath) ? JSON.parse(readFileSync(awPath, 'utf8')) : null;
  const aw0 = raw && raw.honours ? raw : null;
  // Olympic medals also come from Wikipedia's infobox tables (data/medals.raw.json, merged by
  // medals.merge in build.py): per colour and year, whichever source records more. Redone
  // here from the two extracts so the card is checked against them, not against build.py.
  const mdPath = here + '../data/medals.raw.json';
  const md = aw0 && existsSync(mdPath) ? JSON.parse(readFileSync(mdPath, 'utf8')).people : null;
  const aw = aw0 && md ? { ...aw0, honours: {} } : null;
  if (aw) {
    for (const q of new Set([...Object.keys(aw0.honours), ...Object.keys(md)])) {
      const wd = aw0.honours[q] || [];
      const by = (rows) => rows.reduce((m, h) => { const k = h[0] + '|' + h[1]; m[k] = (m[k] || 0) + 1; return m; }, {});
      const a = by(wd.filter((h) => h[0].startsWith('Olympic '))), b = by((md[q] || []).map((g) => [`Olympic ${g[0]} medal`, g[1]]));
      const out = wd.filter((h) => !h[0].startsWith('Olympic '));
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const [label, y] = k.split('|');
        for (let i = 0; i < Math.max(a[k] || 0, b[k] || 0); i++) out.push([label, y === 'null' ? null : +y]);
      }
      aw.honours[q] = out;
    }
  }
  if (!aw) console.log('note: no honours or medals extract beside this copy; medallists read from the shipped rows');
  const hon = (p) => p[L.P.HONOURS] || '';
  for (const [name, X] of [['studied', D], ['worked', F]]) {
    const medallists = X.people.filter((p) => (aw ? (aw.honours[p[L.P.Q]] || []).some((h) => h[0].startsWith('Olympic')) : /Olympic (gold|silver|bronze) medal/.test(hon(p))));
    if (name === 'studied') ok('studied: medallists in the extract are in the view', medallists.length >= 50, medallists.length);
    const found = new Set(L.filterPeople(X.people, { q: 'olympic medal' }).map((p) => p[L.P.Q]));
    const missed = medallists.filter((p) => !found.has(p[L.P.Q]));
    ok(`${name}: "olympic medal" finds every medallist`, !missed.length, `${missed.length} missed: ${missed.slice(0, 3).map((p) => p[L.P.NAME]).join(', ')}`);
    if (aw) {
      // every medal in the extract is on the card: the count of a colour equals the events
      const short = medallists.filter((p) => {
        for (const c of ['gold', 'silver', 'bronze']) {
          const want = aw.honours[p[L.P.Q]].filter((h) => h[0] === `Olympic ${c} medal`).length;
          const m = hon(p).match(new RegExp(`Olympic ${c} medal ([^;]*)`));
          const shown = m ? m[1].split(', ').reduce((n, y) => n + (/×(\d+)/.test(y) ? +y.match(/×(\d+)/)[1] : 1), 0) : 0;
          if (want !== shown) return true;
        }
        return false;
      });
      ok(`${name}: each card shows as many medals of each colour as the extract has events`, !short.length, short.slice(0, 3).map((p) => `${p[L.P.NAME]}: ${hon(p)}`).join(' / '));
    }
  }
  const kl = D.people.find((p) => p[L.P.NAME] === 'Katie Ledecky');
  eq('a year medalled in more than once reads as ×n, colours as clauses', kl && hon(kl), 'Olympic gold medal 2012, 2016 ×4, 2020 ×2, 2024 ×2; Olympic silver medal 2016, 2020 ×2, 2024; Olympic bronze medal 2024');
  // Her real record, 9 gold, 4 silver, 1 bronze through Paris 2024: Wikidata alone had 7/3/0.
  const tally = (p, c) => { const m = hon(p).match(new RegExp(`Olympic ${c} medal ([^;]*)`)); return m ? m[1].split(', ').reduce((n, y) => n + (/×(\d+)/.test(y) ? +y.match(/×(\d+)/)[1] : 1), 0) : 0; };
  eq('Ledecky reads her real 9 gold, 4 silver, 1 bronze', kl && ['gold', 'silver', 'bronze'].map((c) => tally(kl, c)), [9, 4, 1]);
  // Paris 2024: Wikidata listed 5 medals for all of Stanford, Wikipedia's tables 19.
  const paris = L.filterPeople(D.people, { q: 'olympic 2024' });
  ok('"olympic 2024" finds the Paris medallists, Huske and Allman among them', paris.length >= 8 && ['Torri Huske', 'Valarie Allman', 'Katie Ledecky'].every((n) => paris.some((p) => p[L.P.NAME] === n)), paris.map((p) => p[L.P.NAME]).join(', '));
  const am = D.people.find((p) => p[L.P.NAME] === 'Alexander Massialas');
  ok('Youth Olympic medals are not Olympic medals (Massialas 2010)', am && !/2010/.test(hon(am)), am && hon(am));
  // Janet Evans won 3 golds in 1988 and 1 gold + 1 silver in 1992; her summary statements on
  // the Games themselves once added a 4th 1988 gold and a 2nd 1992 silver.
  const je = D.people.find((p) => p[L.P.NAME] === 'Janet Evans');
  eq('a Games-level summary statement does not add to the event medals', je && hon(je), 'Olympic gold medal 1988 ×3, 1992; Olympic silver medal 1992');
  const ss = D.people.find((p) => p[L.P.NAME] === 'Summer Sanders');
  eq('gold reads before silver before bronze in one year', ss && hon(ss), 'Olympic gold medal 1992 ×2; Olympic silver medal 1992; Olympic bronze medal 1992');
  const ks = D.people.find((p) => p[L.P.NAME] === 'Karl Barry Sharpless');
  ok('a Nobel stays first on its line', ks && hon(ks).startsWith('Nobel Prize in Chemistry 2001, 2022'), ks && hon(ks));
  const turing = L.filterPeople(F.people, { q: 'turing award' });
  ok('"turing award" finds Knuth and Hennessy among those who worked here', ['Donald Knuth', 'John L. Hennessy'].every((n) => turing.some((p) => p[L.P.NAME] === n)), turing.length);
  const fields = L.filterPeople(F.people, { q: 'fields medal' });
  ok('"fields medal" finds Mirzakhani', fields.some((p) => p[L.P.NAME] === 'Maryam Mirzakhani'), fields.length);
  ok('"pulitzer" finds someone who studied here', L.filterPeople(D.people, { q: 'pulitzer' }).some((p) => /Pulitzer Prize/.test(hon(p))));
}

// --- What they took at Stanford ---------------------------------------------------------
// Every card is someone from Stanford, and until 2026-12-05 none said what they did here.
// P69's qualifiers do, where anyone filled them in: degree (P512), field (P812), end (P582).
{
  const row = mk('Q7', 'Lee Roe', 'banker', 1960, 'Lagos', ['Q1033']);
  row[9] = []; row[10] = 1; row[L.P.HONOURS] = null; row[L.P.STUDY] = 'MBA 1991, Graduate School of Business';
  eq('P.STUDY comes after the optional honours field', L.P.STUDY, L.P.HONOURS + 1);
  eq('"mba" finds a row whose description does not say so', L.filterPeople([row], { q: 'mba' }).length, 1);
  eq('the school and year are searchable too', L.filterPeople([row], { q: 'graduate business 1991' }).length, 1);
  ok('a null honours field does not print or match as "null"', L.filterPeople([row], { q: 'null' }).length === 0);
  // Short words match at a word start only.
  const amb = mk('Q6', 'Mukesh Ambani', 'businessman', 1957, 'Mumbai', ['Q668']);
  const astro = mk('Q5', 'Ann Astro', 'American astrophysicist', 1950, 'Ohio', ['Q30']);
  eq('"mba" does not match inside Ambani or Mumbai', names(L.filterPeople([amb, row], { q: 'mba' })), ['Lee Roe']);
  eq('"ba" matches a word it starts (banker), not one it sits inside (Ambani)', names(L.filterPeople([amb, row, astro], { q: 'ba' })), ['Lee Roe']);
  eq('a long word still matches inside one', names(L.filterPeople([amb, astro], { q: 'physicist' })), ['Ann Astro']);
  // Where 'long' starts: four letters is the shortest word allowed inside another, three the
  // longest held to a word start. 'physicist' (nine) is far from that line, so moving it
  // changed nothing a test could see; 'phys' and 'phy' against astrophysicist sit on it.
  eq('four letters is long enough to sit inside a word', names(L.filterPeople([amb, astro], { q: 'phys' })), ['Ann Astro']);
  eq('three letters is not, even for the same word', names(L.filterPeople([amb, astro], { q: 'phy' })), []);
  eq('a short word at the very start of the text matches', names(L.filterPeople([amb, astro], { q: 'muk' })), ['Mukesh Ambani']);
  eq('a short word after punctuation matches', L.atWordStart('in (cs), phd', 'cs') && L.atWordStart('x-ba', 'ba') && !L.atWordStart('cuba', 'ba'), true);
  const stPath = here + '../data/study.raw.json';
  const sx = existsSync(stPath) ? JSON.parse(readFileSync(stPath, 'utf8')).people : null;
  if (!sx) console.log('note: data/study.raw.json not beside this copy; study lines checked on the shipped rows only');
  // build.py's rule: a line when some statement has a degree, a field, a year, or names a
  // school rather than the university.
  const says = (q) => (sx[q] || []).some((st) => st.deg.length || st.maj.length || st.end || st.school !== 'Q41506');
  // ...or, when no statement has a degree, the Wikipedia infobox names one (alma.py, pinned by
  // test/alma.test.py): such a card must at least have an infobox field that names Stanford.
  const alPath = here + '../data/alma.raw.json';
  const ax = existsSync(alPath) ? JSON.parse(readFileSync(alPath, 'utf8')).people : null;
  for (const [name, X] of [['studied', D], ['worked', F]]) {
    const carry = X.people.filter((p) => p[L.P.STUDY]);
    ok(`${name}: hundreds of cards say what they took`, carry.length >= (name === 'studied' ? 1200 : 120), carry.length);
    // a study line is the last field, or padding (null) only when another birthplace (P.ELSE) follows it
    const shapeOk = (p) => p.length <= L.P.ELSE + 1 && (p.length < L.P.STUDY + 1 || typeof p[L.P.STUDY] === 'string' && p[L.P.STUDY].length > 0 || p.length === L.P.ELSE + 1 && p[L.P.STUDY] === null)
      && (p.length < L.P.ELSE + 1 || p[L.P.ELSE] && typeof p[L.P.ELSE] === 'object' && Object.keys(p[L.P.ELSE]).length > 0);
    ok(`${name}: a study line is the last field, never padding`, X.people.every(shapeOk), X.people.filter((p) => !shapeOk(p)).slice(0, 2).map((p) => JSON.stringify(p)).join(' / '));
    ok(`${name}: no study line says "null", "undefined" or starts with a separator`, !carry.some((p) => /null|undefined|^[,;] |[,;] *$/.test(p[L.P.STUDY])), carry.filter((p) => /null|undefined|^[,;] |[,;] *$/.test(p[L.P.STUDY])).slice(0, 3).map((p) => p[L.P.STUDY]).join(' / '));
    if (sx) {
      const mute = X.people.filter((p) => !p[L.P.STUDY] && says(p[L.P.Q]));
      ok(`${name}: everyone whose statements say something carries a line`, !mute.length, `${mute.length}: ${mute.slice(0, 3).map((p) => p[L.P.NAME]).join(', ')}`);
    }
    if (sx && ax) {
      const fromInfobox = X.people.filter((p) => p[L.P.STUDY] && !says(p[L.P.Q]));
      const unexplained = fromInfobox.filter((p) => !ax[p[L.P.Q]]);
      ok(`${name}: a line no statement explains comes from an infobox that names Stanford`, !unexplained.length, `${unexplained.length}: ${unexplained.slice(0, 3).map((p) => p[L.P.NAME]).join(', ')}`);
      ok(`${name}: the infobox fills hundreds of bare statements`, fromInfobox.length >= (name === 'studied' ? 500 : 30), fromInfobox.length);
    }
  }
  const st = (n, X = D) => { const p = X.people.find((p) => p[L.P.NAME] === n); return p ? p[L.P.STUDY] || null : 'MISSING'; };
  eq('Sergey Brin: the degree, its field and the year', st('Sergey Brin'), "master's degree in computer science 1995");
  eq('Larry Page: abbreviated, no year recorded', st('Larry Page'), 'MS in computer science');
  eq('Ron Rivest: a bare statement, filled from his infobox', st('Ron Rivest'), 'MS and PhD');
  eq('Peter Thiel: two statements, the school named on the one that has it', st('Peter Thiel'), 'BA; JD, Law School');
  // P582 without a degree is when he stopped, not a class year: Kennedy audited GSB in 1941.
  eq('John F. Kennedy: a year with no degree reads "until"', st('John F. Kennedy'), 'until 1941, Graduate School of Business');
  eq('Mitt Romney: the same with no school', st('Mitt Romney'), 'until 1966');
  eq('Doug Burgum: a statement another one says more fully is not repeated', st('Doug Burgum'), 'MBA 1980, Graduate School of Business');
  const mba = L.filterPeople(D.people, { q: 'mba' });
  ok('"mba" finds the MBAs, few of whom say it in their description', mba.length >= 40 && mba.filter((p) => !/mba/i.test(p[L.P.DESC])).length >= 30, mba.length);
  const cs = L.filterPeople(D.people, { q: 'computer science' });
  ok('"computer science" finds Page and Brin', ['Larry Page', 'Sergey Brin'].every((n) => cs.some((p) => p[L.P.NAME] === n)), cs.length);
}

// --- one birthplace per card -------------------------------------------------------
// Wikidata records two birthplaces for some people. build.py printed the lowest QID's but
// counted every one's states: Neal Mohan read "Lucknow, Indiana" in the everywhere list, and
// Tamara Munzner "United States, Minnesota" though Minneapolis is recorded. pick_place now
// chooses one, and the place, the dot and the states all come from it.
{
  const nm = { countryName: (q) => byQ.get(q)?.name, stateName: (q) => D.states.names?.[q] };
  const card = (q, X = D) => { const p = X.people.find((p) => p[0] === q); return p ? L.whereBorn(p, nm) : 'MISSING'; };
  eq('Neal Mohan reads Lafayette, Indiana (his Wikipedia article\'s birthplace)', card('Q116795802'), 'Lafayette, Indiana; also recorded: Lucknow, India');
  eq('Tamara Munzner reads Minneapolis, not the country item', card('Q21044810'), 'Minneapolis, Minnesota');
  eq('Leonard Ratner (faculty) the same', card('Q15430576', F), 'Minneapolis, Minnesota');
  eq('Amy Balkin: one place, one state', card('Q4749091'), 'Baltimore, Maryland');
  const q = (u) => (u || '').split('/').pop();
  for (const [name, X, file] of [['studied', D, 'people'], ['worked', F, 'faculty']]) {
    const rp = here + `../data/${file}.raw.json`;
    if (!existsSync(rp)) { console.log(`note: data/${file}.raw.json not beside this copy; birthplaces checked on the named cards only`); continue; }
    const sp = JSON.parse(readFileSync(here + '../data/states.raw.json', 'utf8')).places;
    const places = new Map(), countryItems = new Set();
    for (const r of JSON.parse(readFileSync(rp, 'utf8')).rows) {
      countryItems.add(q(r.country));
      if (!places.has(q(r.p))) places.set(q(r.p), new Map());
      places.get(q(r.p)).set(q(r.place), r.placeLabel);
    }
    const bad = [];
    let multi = 0;
    for (const p of X.people) {
      const ps = places.get(p[0]);
      if (!ps || ps.size < 2) continue;
      multi++;
      // the recorded birthplace(s) the card prints; a venue prints as "Town (building)"
      const hits = [...ps].filter(([, label]) => p[L.P.PLACE] === label || (p[L.P.PLACE] || '').endsWith(`(${label})`));
      const agrees = hits.some(([b]) => JSON.stringify([...(p[L.P.CS].includes(L.US) ? sp[b] || [] : [])].sort()) === JSON.stringify(p[L.P.ST]));
      const town = [...ps.keys()].some((b) => !countryItems.has(b));
      if (!agrees || (town && hits.every(([b]) => countryItems.has(b)))) bad.push(`${p[1]}: ${L.whereBorn(p, nm)}`);
    }
    ok(`${name}: a card with several recorded birthplaces prints one, with that one's state, and a town over a country`,
      multi >= 8 && !bad.length, `${multi} with several; ${bad.length} wrong: ${bad.slice(0, 4).join('; ')}`);
  }
}

console.log(`${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

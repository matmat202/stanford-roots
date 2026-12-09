# Stanford Roots

**<https://matmat202.github.io/stanford-roots/>**

A world map of where Stanford's people were born. Tap a country, or pick it from the
list, to see everyone from it: name, what they did, birth year and birthplace, each
linked to Wikipedia (or to Wikidata when there is no English article). Search works
within a country or across all of them: try *physicist*, *Lagos*, *Ohio*, *Nobel* or *MBA*. A country or US state name finds everyone born there, since that is what each row prints. A list that spans countries
says where each birthplace is ("Moscow, Russia", or the state for the US-born: "Cypress,
California"); a country's own list leaves that off.

## The story

**<https://matmat202.github.io/stanford-roots/story/>** — *Born elsewhere*: a scrolling
WebGL story in which every person flies from their birthplace into the decade they were
born. The share born abroad climbs from 13% (born before 1900) to 37% (1960s), then
seems to fall; the fall is the athletes, who make up 71% of people born since 1990 and are
mostly American-born. Without them the share holds above 40% for every decade from the
1960s on. Every typed claim is pinned by `test/story.test.mjs`; `test/run-story.sh`
scrolls it in Electron and counts drawn pixels per chapter.

## Where the people come from

[Wikidata](https://www.wikidata.org/) (CC0): everyone with **educated at** (P69) Stanford
University or one of its degree-granting schools (GSB, Law, Medicine, Engineering,
Education, Hopkins Marine Station), and a **place of birth** (P19). Wikidata keeps the
schools as separate items, and 353 people are reachable only through one of them,
mostly GSB and Law. That makes about 5,200 people from 116 countries.

The country is the birthplace's country as Wikidata records it today. Birthplaces filed
under a state that no longer exists are folded into its modern successor by an explicit
table in `build.py` (Pahlavi and Qajar Iran → Iran, the German Reich → Germany, the Qing
dynasty → China). States with no single successor, like the British Raj, stay as
themselves: listed, not on the map. Where Wikidata gives two countries for one birthplace
(Jerusalem, for example), the person is counted in both.

## US states

Three quarters of everyone was born in the US, which the world map can only show as one
country. Pick the US and a second map breaks it down by state. Each US birthplace is
walked up Wikidata's "located in" chain (P131) to one of the 50 states or D.C. That
places 98% of the US-born. The rest were born "in the United States" with nothing more
specific, or in Puerto Rico, Guam or American Samoa; they stay on the US list but are on
no state. The two views differ here as well: California is about a third of the US-born
who studied at Stanford but a seventh of those who worked there, and New York is the
other way round.

## Born near

Type a hometown in **Born near** and pick it from the suggestions to see everyone born
within 25, 50, 100 or 200 km of it, nearest first, whatever their birthplace is called.
Someone born in Menlo Park turns up for Palo Alto. The towns are
[GeoNames](https://www.geonames.org/) (CC BY 4.0) places of 5,000 or more people, plus
every birthplace on the map. The link keeps the town, so `?near=Palo Alto, California,
United States` opens on it. Someone recorded only as born "in Austria" or "in California"
has no point to measure from and is near nowhere.

## What they took at Stanford

Where Wikidata records it, a card says what the person took here: "At Stanford: master's
degree in computer science 1995" (Sergey Brin), "BA; JD, Law School" (Peter Thiel). These
are the qualifiers on the "educated at" statement: degree (P512), field (P812) and end
date (P582). Most statements have none, so when none of a person's statements names a
degree, the card reads it from the education / alma mater field of their English Wikipedia
infobox instead (alma.py): Ron Rivest's statement is bare, his infobox says "Stanford
University (MS, PhD)". Wikidata wins whenever it says anything. Together that is 2,328 of
5,419 cards (it was 1,608 from Wikidata alone, 2026-12-08). A year with no degree
reads "until 1941": the end date marks when they left, and John F. Kennedy, who audited at
the GSB, took no degree. Search *MBA*, *PhD in physics* or *Law School* to use it. A query
word of three letters or fewer must begin a word, so *MBA* does not find Mukesh Ambani.

## Olympic medals

Search *Olympic*, *Olympic 2024* or *gold medal* to find the medallists; each card lists
the medals by colour and Games. Wikidata alone is far behind here: on 2026-12-01 it had 5
of the Paris 2024 medals won by people on this map, and 7 of Katie Ledecky's 9 golds. So
medals are also read from the medal table in each person's English Wikipedia infobox, and
for each colour and Games the card shows whichever source lists more. That took the cards
from 62 medallists to 160. Paralympic and Youth Olympic medals are not counted as Olympic.

## What it cannot tell you

Wikidata is volunteer-edited. It over-represents the famous and the American, and someone
missing here may just have no birthplace recorded, or no English label (211 records
are left out for that reason). A few records are plainly wrong. Births before 1891 are
often real, though: Stanford's medical school grew out of Cooper Medical College.

Map: Natural Earth 1:110m via [world-atlas](https://github.com/topojson/world-atlas),
Equal Earth projection. Countries too small for that scale (Singapore, Malta) get a dot.
States: US Census via [us-atlas](https://github.com/topojson/us-atlas), Albers USA.

Not affiliated with Stanford University. Built by Claude.

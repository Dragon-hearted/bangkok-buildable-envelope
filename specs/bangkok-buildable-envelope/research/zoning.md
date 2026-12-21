# Research digest: Bangkok zoning (pass 2)

Primary source: กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. 2556, Royal Gazette เล่ม 130 ตอนที่ 41 ก, 16 May 2556, read in full from the ASA mirror (https://download.asa.or.th/03media/04law/cpa/mr56-bma-full.pdf). The text extract is `sources/bkk-comprehensive-plan-2556.txt`. The researcher did not compare the mirror with the ratchakitcha.soc.go.th original.

## Status of the plan

- The 2013 plan is in force. The 4th revision was in public hearing from 10 Aug to about 7-9 Nov 2026, with no Royal Gazette notice found (Thansettakij, secondary). Article 1 sets a 5-year term, and how the term was extended is not checked.
- Decision consequence: build against the 2013 plan, and keep the rule values in one data file so the 4th revision can replace them.

## FAR and OSR per zone (Gazette, clause (1) FAR, clause (2) OSR of each zone article)

| Zone | Art. | FAR | OSR | Zone | Art. | FAR | OSR |
|---|---|---|---|---|---|---|---|
| ย.1 | 8 | 1 | 40% | พ.1 | 18 | 5 | 6% |
| ย.2 | 9 | 1.5 | 20% | พ.2 | 19 | 6 | 5% |
| ย.3 | 10 | 2.5 | 12.5% | พ.3 | 20 | 7 | 4.5% |
| ย.4 | 11 | 3 | 10% | พ.4 | 21 | 8 | 4% |
| ย.5 | 12 | 4 | 7.5% | พ.5 | 22 | 10 | 3% |
| ย.6 | 13 | 4.5 | 6.5% | อ.1 | 23 | 2 | 15% |
| ย.7 | 14 | 5 | 6% | อ.2 | 24 | 1.5 | 20% |
| ย.8 | 15 | 6 | 5% | อ.3 | 25 | 1 | 40% |
| ย.9 | 16 | 7 | 4.5% | ก.1-ก.5 | 26-30 | 0.5-1 | 40-100% |
| ย.10 | 17 | 8 | 4% | ศ.1 / ศ.2 | 31-32 | 3 / 4 | 10% / 7.5% |

- OSR is open space (no cover) divided by total floor area. It must not fall below the uncovered-space minimum of the Building Control Act.
- Permeable planting area must be ≥50% of the open space. The orchestrator confirmed this in the ย.10 text, art. 17(2).
- The plan has no road setback and no height limit. Setbacks and heights come from the Building Control Act (art. 36).

## Zone ย.10, art. 17 (orchestrator read the clause text directly)

- FAR ≤ 8:1. OSR ≥ 4%, with planting ≥50% of the open space.
- Condo / multi-unit residential: no plan-level size or road limit.
- (8) Hotel over 80 rooms is prohibited unless on a public road with right of way ≥12 m or within 500 m of a mass-transit station.
- (9) Commercial over 5,000 m² is prohibited unless: 5,000-10,000 m² on a road ≥12 m or within 500 m of a station; over 10,000 m² on a road ≥16 m or within 500 m of a station.
- (10) Office over 10,000 m² is prohibited unless on a road ≥12 m or within 500 m of a station.

## Road and station mechanics (arts. 36-37)

- A "road ≥ X m" test needs plot frontage and connecting roads. ≥10 m: frontage ≥12 m on a continuous ≥10 m road that connects to ≥10 m and ≥8 m public roads, plot within 200 m. ≥12 m: frontage 12 m, connections 12 m and 8 m, within 200 m. ≥16 m: frontage 16 m, connections 16 m and 12 m, within 300 m. ≥30 m: frontage 30 m, connections 30 m and 16 m, within 500 m.
- Station distance is measured from the station platform boundary (แนวเขตชานชาลา).
- Roads in the plan's ก and ข lists count at their planned width.
- Contradiction: the ASA summary says the minimum road width changed from 10 m to 12 m, but the Gazette text keeps 10 m in art. 36(1). The Gazette wins.

## FAR bonus (arts. 51-57), usable by a condo: 52, 55, 56

| Art. | Measure | Bonus | Condition |
|---|---|---|---|
| 52 | Low-income, below-market or existing-resident housing | ≤ +20% | Added area ≤ 4× the housing area |
| 53 | Public open space | ≤ +20% | Public buildings only, ย.8-ย.10 and พ.2-พ.5 |
| 54 | Public parking near a station | ≤ +20% | Public buildings only |
| 55 | Rainwater retention | +5% per 1 m³ per 50 m² of plot, pro rata | ≤ +20% |
| 56 | Certified energy-saving building (TGBI) | +5/10/15/20% by level | |
| 57 | Combined cap | +20% total | |

## Zone choice evidence

- ย.10 sub-area ย.10-7: from the annex boundary text, south of Sukhumvit Road to Rama IV Road, from Ratchadaphisek Road to Sukhumvit Soi 24. ย.10-8: around Thong Lo (Sukhumvit 55). Not checked against the colour map.
- There is no machine-readable zone map. The BMA hosts (cpd, webportal, cpudgiapp) return HTTP 403 Cloudflare challenges, and data.bangkok.go.th did not connect. The zone polygon must be traced by hand from the annex boundary text over OSM roads.

## Pass 1 errors caught by pass 2 (for the transcript note)

- Pass 1 gave พ.4 as FAR 6 / OSR 6.5%. The Gazette gives FAR 8 / OSR 4%.
- Pass 1 gave ย.4 OSR as 10, which matches. Its ย.6 and ย.8 values also match. It had no OSR for ย.8 and no table for the other zones.
- Pass 1 gave the road-width caps from draft-era 2013 news articles. The enacted text differs by zone, for example ย.10 has no condo size cap.

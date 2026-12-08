# Market data sources (Pacific Palisades only)

Built by `scripts/build_market_data.py`, `scripts/build_rebuild_timing.py` and `scripts/build_home_size.py` from raw files kept in `private/raw-data/` (git-ignored).
Only neighborhood totals are published here: no addresses, parcel numbers, permit numbers or single-property locations.
Grid squares with fewer than 10 inspected homes are left out.

| File | Source | Terms |
|---|---|---|
| permits.json, grid.json | City of Los Angeles, Department of Building and Safety, "Building Permits Issued from 2020 to Present" (data.lacity.org) | Public open data, provided "as is" (disclaimer.lacity.gov). |
| rebuild-timing.json | Same City of LA permit data: fitted curves of permit-to-certificate times (by home size) and projected totals by month | Same as above. Estimates, not official figures. |
| damage.json, grid.json | CAL FIRE Damage Inspection (DINS) data | CC BY. Credit: CAL FIRE. |
| hmda.json | Home Mortgage Disclosure Act public data, FFIEC / CFPB (ffiec.cfpb.gov/data-browser) | Public data. |
| insurance.json | California Department of Insurance, residential policies by ZIP code (insurance.ca.gov) | State website content is public domain unless noted. |
| home-size.json | Same City of LA permit data: median square footage of new single-family homes, before vs. since the fire | Same as permits. Declared permit "valuation" is not used: owners declare it for permit fees and it runs far below real build cost. |
| rates.json | Freddie Mac Primary Mortgage Market Survey® (freddiemac.com/pmms), weekly | Public; cite "Freddie Mac". Entered by hand; update weekly. |
| schools.json | California Department of Education School Profile (2025-26 enrollment); LAist, Jan 2026 (pre-fire enrollment and elementary 2025-26 figures) | CDE data is public. LAist figures are cited facts, not copied text. |
| la-metro-hpi.json | FHFA House Price Index, purchase-only, metro division 31084 | Free to use. Cite "Source: FHFA HPI®". |

Not used: FHFA ZIP-level index (no Pacific Palisades values after 2021), Zillow and Redfin (reuse terms unclear; Redfin's terms forbid scraping), MLS listing data (licensed to agents, not for republishing).

Also not used: HUD Fair Market Rents and Census median rent (they describe typical apartments for vouchers, far below what a displaced Palisades family pays to rent a comparable house, so they would understate the cost of waiting). CDI insurance counts after 2023 aren't published yet.

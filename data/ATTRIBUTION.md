# Atribuce a podmínky užití – Litovel v datech

Tento soubor shrnuje zdroje, licence a podmínky užití komponent publikace. Úplný inventář je v `distribution-inventory.json`.

## Software a metodika

- Municipal Development Framework: software AGPL-3.0-only; původní metodika a dokumentace CC BY-SA 4.0; příslušné texty jsou v adresáři `LICENSES/`.
- JavaScript a CSS jsou součástí `software-source/` a `assets/`; žádné externí knihovny ani síťové služby nejsou načítány.

## Data, odvozené výstupy a mapové vrstvy

- **Konsolidované ověřené důkazy a odvozené registry; zdroje v data/sources-public.json** – evidence-and-registers
- **Municipal Development Framework** – other-public-files
- **Municipal Development Framework; licence notices in LICENSES/ and THIRD-PARTY-NOTICES.md** – publication-software-assets
- **Municipal Development Framework; obecní data podle uvedených zdrojů** – pages-czech-static
- **Municipal Development Framework; podmíněné demografické scénáře** – generated-demography-age-composition-chart
- **Municipal Development Framework; podmíněné fiskální citlivosti z ověřeného fiskálního běhu** – fiscal-sensitivity-extracts
- **Municipal Development Framework; podmíněné kohortní scénáře z ověřeného demografického běhu** – demography-age-composition-extracts
- **Municipal Development Framework; podmíněný model sdílených daňových příjmů** – generated-fiscal-sensitivity-chart
- **Municipal Development Framework; zdroje podle vrstev a tabulek** – generated-figures-and-tables
- **Municipal Development Framework; ČSÚ – API Mobilita for migration chart data** – generated-demography-migration-chart
- **Odvozené datové řady z ověřených analytických běhů; zdroje v ATTRIBUTION.md a zdroji** – chart-data-extracts
- **Český statistický úřad – API Mobilita (DojizdkovyProud, matice migrace, ukazatel POCET)** – demography-migration-extracts
- **Český statistický úřad – API Mobilita, otevřená data MOS a datová sada OBY06; výpočet Municipal Development Framework** – demography-international-migration-extract
- **ČÚZK (RÚIAN/VFR/katastr), VÚV TGM, AOPK ČR, místní úřední plánovací dokumenty podle zdrojů vrstev** – geospatial-presentation-extracts

## Vyloučené komponenty

- `raw_national_source_archives_and_caches` – not distributed; raw national archives and source caches remain in analytical source store (stav práv: excluded_by_scope)
- `raw_upstream_geojson_and_parquet_layers` – not distributed; only deterministic simplified presentation extracts and safe descriptive properties are published (stav práv: excluded_raw_source_not_redistributed)
- `raw_upstream_domain_csv_outputs` – not distributed verbatim; only gated public extracts, indicators, evidence subset and claim/finding registers are published (stav práv: excluded_raw_source_not_redistributed)
- `other_municipalities_raw_records` – not distributed; publication is scoped to the selected municipality only (stav práv: excluded_by_scope)
- `private_execution_metadata_and_filesystem_paths` – not distributed; execution metadata and local paths remain outside the website (stav práv: excluded_private_metadata)
- `private_review_records_and_internal_diagnostics` – not distributed; the website contains reader-facing verification and summarized diagnostics (stav práv: excluded_private_review)
- `personal_or_ownership_information` – not distributed; no personal ownership records are included in the publication scope (stav práv: excluded_personal_data)
- `restricted_or_unavailable_spatial_sources` – forest_protection_zone and infrastructure_national are unavailable/restricted in the verified run and are not represented as zero (stav práv: excluded_unresolved_or_unavailable_source)

## Schválení vydání

Vydání schválil(a) Honza Kašík dne 2027-01-01; odpovědný vydavatel: Honza Kašík; opravy a připomínky: https://github.com/honza-kasik/litovle.cz/issues; zdrojový kód: https://github.com/honza-kasik/municipal-development-framework.

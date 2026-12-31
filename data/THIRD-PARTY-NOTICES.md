# Third-party components

The framework source uses separately installed dependencies. It conveys no third-party
datasets, source PDFs, fonts, compiled wheels or browser library. Source/data rights
belong to each consuming project and are separate from the framework's software licence.
The browser JavaScript and stylesheet in the package are corresponding project source.

| Dependency | Upstream licence family | Use |
| --- | --- | --- |
| DuckDB, PyYAML, jsonschema | MIT | Data queries, YAML, validation |
| Polars | MIT | Data normalization and aggregation |
| PyMuPDF | AGPL-3.0 or upstream commercial licence | Optional PDF extraction; this package uses the AGPL release |
| GeoPandas, Shapely, xlrd | BSD family | Optional geospatial and legacy tabular processing |
| Jinja2, MarkupSafe | BSD-3-Clause | HTML templates of the website |
| pyproj, Pyogrio | MIT | Optional CRS and spatial I/O |
| PyArrow | Apache-2.0 | Optional Arrow and geospatial exchange |
| pytest, Ruff | MIT | Development tooling |

Native wheels may convey further upstream components (for example GEOS, PROJ and
GDAL). This repository only declares dependencies. Preserve each distribution's bundled
notices when redistributing a dependency or environment. Local package metadata and
licence texts were inspected for the dependency families used in the verification run.

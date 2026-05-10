# Neo4j Dependency Graph Design

## Goal

Add Neo4j as a separate investigation layer alongside the existing pipeline. Existing FE + JSON output untouched. Neo4j enables Cypher-based traversal of Oracle object dependencies including packages with their internal procedures/functions.

## Data Model

### Node labels (multi-label: every node also carries `:DbObject`)

| Label | Properties |
|-------|-----------|
| `:Table` | name, schema |
| `:View` | name, schema |
| `:Package` | name, schema |
| `:Procedure` | name, schema, standalone (bool) |
| `:Function` | name, schema, standalone (bool) |
| `:Trigger` | name, schema, trigger_type, triggering_event |
| `:Type` | name, schema |
| `:Sequence` | name, schema |
| `:Synonym` | name, schema |

PACKAGE BODY merged into `:Package`. PROCEDURE and FUNCTION kept distinct (unlike existing build.ts normalization).

### Relationship types

| Relationship | From → To | Source |
|-------------|-----------|--------|
| `DEPENDS_ON` | DbObject → DbObject | dependencies.csv |
| `CONTAINS` | Package → Procedure\|Function | procedures.csv (new) |
| `REFERENCES` | Table → Table | parent_child.csv (FK) |
| `FIRES_ON` | Trigger → Table\|View | trigger_details.csv |

## New SQL Query

`sample/query-scripts/procedures.sql` — queries `all_procedures`:

```sql
SELECT owner, object_name AS package_name, procedure_name, object_type
FROM all_procedures
WHERE owner IN ('CO', 'HR', 'SH')
  AND procedure_name IS NOT NULL
ORDER BY object_name, procedure_name;
```

Produces `data/procedures.csv`.

## Loading

- Config: `.env` file (`NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`)
- New CLI command: `npm start load`
- Strategy: wipe (`MATCH (n) DETACH DELETE n`) then bulk insert
- New module: `src/neo4j.ts`

## Sample Schema Extension

Add package `PKG_HR_REPORTS` to HR schema in Docker sample DB:
- `GET_EMPLOYEE_DETAILS` procedure (references EMPLOYEES, DEPARTMENTS)
- `CALC_ANNUAL_SALARY` function (references EMPLOYEES, JOBS)
- A view or trigger that depends on the package

## What stays unchanged

- `src/build.ts` — no modifications
- `src/usages.ts` — no modifications
- `graph/` React visualizer — no modifications
- All existing CSV files and JSON output

# Neo4j Dependency Graph Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `load` CLI command that pushes all Oracle dependency data into Neo4j as a property graph, enabling Cypher-based traversal — without touching the existing JSON/visualizer pipeline.

**Architecture:** New `src/neo4j.ts` module reads the same CSVs that `build.ts` already processes and bulk-loads them into Neo4j (wipe + re-insert). A new `procedures.sql` query captures package members from `all_procedures`. The sample HR schema is extended with a package so the full pipeline can be tested end-to-end.

**Tech Stack:** `neo4j-driver`, `dotenv`, TypeScript (tsx), Oracle SQLPlus, Docker Compose

---

## File Map

| Action | File | Responsibility |
|--------|------|---------------|
| Create | `src/neo4j.ts` | Connect to Neo4j, wipe, create nodes + relationships |
| Modify | `src/app.ts` | Add `load` CLI command |
| Create | `sample/query-scripts/procedures.sql` | Query `all_procedures` for package members |
| Modify | `sample/execute_queries.sh` | Export `data/procedures.csv` |
| Create | `sample/startup-scripts/02_hr_package.sql` | HR sample package with 2 subprograms |
| Modify | `sample/startup-scripts/init_schema.sh` | Run package script after schema install |
| Create | `.env.example` | Neo4j connection template |
| Modify | `.gitignore` | Ignore `.env` |
| Modify | `package.json` | Add neo4j-driver + dotenv |

---

## Task 1: Install dependencies and env setup

**Files:**
- Modify: `package.json`
- Create: `.env.example`
- Modify: `.gitignore`

- [ ] Install packages:

```bash
npm install neo4j-driver dotenv
```

- [ ] Create `.env.example`:

```
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your_password
```

- [ ] Add `.env` to `.gitignore` — append after existing lines:

```
.env
```

- [ ] Commit:

```bash
git add package.json package-lock.json .env.example .gitignore
git commit -m "feat: add neo4j-driver and dotenv"
```

---

## Task 2: Add procedures.sql

**Files:**
- Create: `sample/query-scripts/procedures.sql`

- [ ] Create `sample/query-scripts/procedures.sql`:

```sql
SET markup csv ON QUOTE off
SET trimspool ON
SET feedback off

-- QUERY START
SELECT
  p.owner,
  p.object_name AS package_name,
  p.procedure_name,
  p.object_type,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM all_arguments a
      WHERE a.owner        = p.owner
        AND a.package_name = p.object_name
        AND a.object_name  = p.procedure_name
        AND a.position     = 0
        AND a.argument_name IS NULL
    ) THEN 'FUNCTION'
    ELSE 'PROCEDURE'
  END AS subprogram_type
FROM all_procedures p
WHERE p.owner IN ('CO', 'HR', 'SH')
  AND p.procedure_name IS NOT NULL
ORDER BY p.object_name, p.procedure_name;
-- QUERY END

EXIT
```

The `subprogram_type` column detects functions by checking `all_arguments` for a return value at position 0 (how Oracle marks function return types).

- [ ] Commit:

```bash
git add sample/query-scripts/procedures.sql
git commit -m "feat: add procedures.sql query for package members"
```

---

## Task 3: Update execute_queries.sh

**Files:**
- Modify: `sample/execute_queries.sh`

- [ ] Add procedures export to `sample/execute_queries.sh` after the existing five query lines and before the `sed` cleanup block:

```bash
docker exec -it oracle_sample /bin/bash -c "sqlplus -s system/password@//localhost/sample @/query-scripts/procedures.sql" > ./data/procedures.csv
```

- [ ] Add `sed` cleanup for procedures.csv after the existing five `sed` lines:

```bash
sed -i '' '/^[[:space:]]*$/d' ./data/procedures.csv
```

- [ ] Commit:

```bash
git add sample/execute_queries.sh
git commit -m "feat: export procedures.csv in execute_queries.sh"
```

---

## Task 4: Extend sample HR schema with PKG_HR_REPORTS

**Files:**
- Create: `sample/startup-scripts/02_hr_package.sql`
- Modify: `sample/startup-scripts/init_schema.sh`

- [ ] Create `sample/startup-scripts/02_hr_package.sql`:

```sql
CONNECT hr/hr@//localhost/sample

CREATE OR REPLACE PACKAGE PKG_HR_REPORTS AS
  PROCEDURE GET_EMPLOYEE_DETAILS(p_emp_id IN NUMBER);
  FUNCTION CALC_ANNUAL_SALARY(p_emp_id IN NUMBER) RETURN NUMBER;
END PKG_HR_REPORTS;
/

CREATE OR REPLACE PACKAGE BODY PKG_HR_REPORTS AS

  PROCEDURE GET_EMPLOYEE_DETAILS(p_emp_id IN NUMBER) AS
    v_emp  EMPLOYEES%ROWTYPE;
    v_dept DEPARTMENTS%ROWTYPE;
  BEGIN
    SELECT * INTO v_emp  FROM EMPLOYEES   WHERE EMPLOYEE_ID  = p_emp_id;
    SELECT * INTO v_dept FROM DEPARTMENTS WHERE DEPARTMENT_ID = v_emp.DEPARTMENT_ID;
    DBMS_OUTPUT.PUT_LINE(v_emp.FIRST_NAME || ' ' || v_emp.LAST_NAME);
    DBMS_OUTPUT.PUT_LINE(v_dept.DEPARTMENT_NAME);
  END GET_EMPLOYEE_DETAILS;

  FUNCTION CALC_ANNUAL_SALARY(p_emp_id IN NUMBER) RETURN NUMBER AS
    v_salary EMPLOYEES.SALARY%TYPE;
  BEGIN
    SELECT e.SALARY INTO v_salary
    FROM EMPLOYEES e
    JOIN JOBS j ON e.JOB_ID = j.JOB_ID
    WHERE e.EMPLOYEE_ID = p_emp_id;
    RETURN v_salary * 12;
  END CALC_ANNUAL_SALARY;

END PKG_HR_REPORTS;
/

EXIT
```

> **Note:** The HR user password defaults to `hr` in Oracle sample schemas. If the container fails to connect, check `sample/db-sample-schemas-23.3/human_resources/hr_install.sql` for the `CREATE USER` statement and update the `CONNECT` line.

- [ ] Modify `sample/startup-scripts/init_schema.sh` — add the package line at the end:

```sh
#!/bin/sh

sqlplus -s system/password@//localhost/sample @/db-sample-schemas-23.3/customer_orders/co_install.sql
sqlplus -s system/password@//localhost/sample @/db-sample-schemas-23.3/human_resources/hr_install.sql
sqlplus -s system/password@//localhost/sample @/db-sample-schemas-23.3/sales_history/sh_install.sql
sqlplus -s system/password@//localhost/sample @/startup-scripts/02_hr_package.sql
```

- [ ] Restart sample DB and regenerate CSVs:

```bash
cd sample && docker compose down && docker compose up -d
```

Wait ~2 minutes for container to be healthy, then:

```bash
cd .. && ./sample/execute_queries.sh
```

- [ ] Verify `data/procedures.csv` contains PKG_HR_REPORTS rows:

```bash
cat data/procedures.csv
```

Expected rows (among others):
```
HR,PKG_HR_REPORTS,CALC_ANNUAL_SALARY,PACKAGE,FUNCTION
HR,PKG_HR_REPORTS,GET_EMPLOYEE_DETAILS,PACKAGE,PROCEDURE
```

- [ ] Commit:

```bash
git add sample/startup-scripts/02_hr_package.sql sample/startup-scripts/init_schema.sh
git commit -m "feat: add PKG_HR_REPORTS sample package to HR schema"
```

---

## Task 5: Create src/neo4j.ts — skeleton, types, connection

**Files:**
- Create: `src/neo4j.ts`

- [ ] Create `src/neo4j.ts`:

```typescript
import neo4j, { Session } from 'neo4j-driver';
import * as dotenv from 'dotenv';
import { readCSV } from './utils';

dotenv.config();

interface CsvTable { TABLE_NAME: string }
interface CsvView { VIEW_NAME: string }
interface CsvDependency {
  REFERENCED_OWNER: string;
  NAME: string;
  TYPE: string;
  REFERENCED_NAME: string;
  REFERENCED_TYPE: string;
}
interface CsvProcedure {
  OWNER: string;
  PACKAGE_NAME: string;
  PROCEDURE_NAME: string;
  OBJECT_TYPE: string;
  SUBPROGRAM_TYPE: string;
}
interface CsvParentChild { parent: string; child: string }
interface CsvTriggerDetail {
  TABLE_NAME: string;
  TRIGGER_NAME: string;
  TRIGGER_TYPE: string;
  TRIGGERING_EVENT: string;
}

function labelFor(type: string): string {
  switch (type.toUpperCase()) {
    case 'TABLE':             return 'Table';
    case 'VIEW':
    case 'MATERIALIZED VIEW': return 'View';
    case 'PACKAGE':
    case 'PACKAGE BODY':      return 'Package';
    case 'PROCEDURE':         return 'Procedure';
    case 'FUNCTION':          return 'Function';
    case 'TRIGGER':           return 'Trigger';
    case 'TYPE':
    case 'TYPE BODY':         return 'Type';
    case 'SEQUENCE':          return 'Sequence';
    case 'SYNONYM':           return 'Synonym';
    default:                  return 'Unknown';
  }
}

export default async function loadIntoNeo4j(): Promise<void> {
  const driver = neo4j.driver(
    process.env.NEO4J_URI ?? 'bolt://localhost:7687',
    neo4j.auth.basic(
      process.env.NEO4J_USER ?? 'neo4j',
      process.env.NEO4J_PASSWORD ?? 'your_password'
    )
  );
  const session = driver.session();
  try {
    await load(session);
  } finally {
    await session.close();
    await driver.close();
  }
}

async function load(session: Session): Promise<void> {
  // Tasks 6 and 7 fill in this function
}
```

- [ ] Commit skeleton:

```bash
git add src/neo4j.ts
git commit -m "feat: neo4j.ts skeleton with types and connection"
```

---

## Task 6: src/neo4j.ts — wipe and create nodes

**Files:**
- Modify: `src/neo4j.ts`

- [ ] Replace the empty `load` function body with node creation logic:

```typescript
async function load(session: Session): Promise<void> {
  console.log('Wiping existing graph...');
  await session.run('MATCH (n) DETACH DELETE n');

  const tables       = (await readCSV('../data/tables.csv'))        as CsvTable[];
  const views        = (await readCSV('../data/views.csv'))         as CsvView[];
  const dependencies = (await readCSV('../data/dependencies.csv'))  as CsvDependency[];
  const procedures   = (await readCSV('../data/procedures.csv'))    as CsvProcedure[];
  const parentChild  = (await readCSV('../data/parent_child.csv'))  as CsvParentChild[];
  const triggerDetails = (await readCSV('../data/trigger_details.csv')) as CsvTriggerDetail[];

  console.log('Creating nodes...');

  for (const t of tables) {
    await session.run('MERGE (n:DbObject:Table {name: $name})', { name: t.TABLE_NAME });
  }

  for (const v of views) {
    await session.run('MERGE (n:DbObject:View {name: $name})', { name: v.VIEW_NAME });
  }

  for (const dep of dependencies) {
    const fromLabel = labelFor(dep.TYPE);
    const toLabel   = labelFor(dep.REFERENCED_TYPE);
    await session.run(
      `MERGE (n:DbObject:\`${fromLabel}\` {name: $name})`,
      { name: dep.NAME }
    );
    await session.run(
      `MERGE (n:DbObject:\`${toLabel}\` {name: $name}) SET n.schema = $schema`,
      { name: dep.REFERENCED_NAME, schema: dep.REFERENCED_OWNER }
    );
  }

  for (const proc of procedures) {
    const memberLabel = proc.SUBPROGRAM_TYPE === 'FUNCTION' ? 'Function' : 'Procedure';
    await session.run(
      `MERGE (n:DbObject:\`${memberLabel}\` {name: $name, package: $pkg})
       SET n.standalone = false, n.schema = $schema`,
      { name: proc.PROCEDURE_NAME, pkg: proc.PACKAGE_NAME, schema: proc.OWNER }
    );
  }

  for (const trig of triggerDetails) {
    await session.run(
      `MERGE (n:DbObject:Trigger {name: $name})
       SET n.trigger_type = $tt, n.triggering_event = $te`,
      { name: trig.TRIGGER_NAME, tt: trig.TRIGGER_TYPE, te: trig.TRIGGERING_EVENT }
    );
  }

  console.log('Nodes created.');
}
```

- [ ] Commit:

```bash
git add src/neo4j.ts
git commit -m "feat: neo4j node creation"
```

---

## Task 7: src/neo4j.ts — create relationships

**Files:**
- Modify: `src/neo4j.ts`

- [ ] Add the relationship creation block to `src/neo4j.ts` inside the `load` function, after the `console.log('Nodes created.')` line and before the closing `}`:

```typescript
  console.log('Creating relationships...');

  for (const dep of dependencies) {
    const fromLabel = labelFor(dep.TYPE);
    const toLabel   = labelFor(dep.REFERENCED_TYPE);
    await session.run(
      `MATCH (a:DbObject:\`${fromLabel}\` {name: $from})
       MATCH (b:DbObject:\`${toLabel}\`   {name: $to})
       MERGE (a)-[:DEPENDS_ON]->(b)`,
      { from: dep.NAME, to: dep.REFERENCED_NAME }
    );
  }

  for (const proc of procedures) {
    const memberLabel = proc.SUBPROGRAM_TYPE === 'FUNCTION' ? 'Function' : 'Procedure';
    await session.run(
      `MATCH (pkg:DbObject:Package    {name: $pkgName})
       MATCH (mem:DbObject:\`${memberLabel}\` {name: $memName, package: $pkgName})
       MERGE (pkg)-[:CONTAINS]->(mem)`,
      { pkgName: proc.PACKAGE_NAME, memName: proc.PROCEDURE_NAME }
    );
  }

  for (const pc of parentChild) {
    await session.run(
      `MATCH (child:DbObject:Table  {name: $child})
       MATCH (parent:DbObject:Table {name: $parent})
       MERGE (child)-[:REFERENCES]->(parent)`,
      { child: pc.child, parent: pc.parent }
    );
  }

  for (const trig of triggerDetails) {
    await session.run(
      `MATCH (t:DbObject:Trigger {name: $trigger})
       MATCH (target:DbObject    {name: $table}) WHERE target:Table OR target:View
       MERGE (t)-[:FIRES_ON]->(target)`,
      { trigger: trig.TRIGGER_NAME, table: trig.TABLE_NAME }
    );
  }

  console.log('Relationships created.');
```

- [ ] Commit:

```bash
git add src/neo4j.ts
git commit -m "feat: neo4j relationship creation DEPENDS_ON CONTAINS REFERENCES FIRES_ON"
```

---

## Task 8: Add load command to app.ts

**Files:**
- Modify: `src/app.ts`

- [ ] Add import after existing imports in `src/app.ts`:

```typescript
import loadIntoNeo4j from "./neo4j";
```

- [ ] Add command after the existing `usages` command block:

```typescript
program
  .command("load")
  .description("Loads database objects and dependencies into Neo4j")
  .action(async () => {
    await time(loadIntoNeo4j);
  });
```

- [ ] Verify help shows the command:

```bash
npm run analyzer -- --help
```

Expected output includes `load` with its description.

- [ ] Commit:

```bash
git add src/app.ts
git commit -m "feat: add load command to CLI"
```

---

## Task 9: End-to-end verification

- [ ] Copy env file and set password:

```bash
cp .env.example .env
# Edit .env: set NEO4J_PASSWORD to match NEO4J_AUTH value in graph/compose.yml
```

- [ ] Start Neo4j:

```bash
cd graph && docker compose up -d && cd ..
```

- [ ] Run load:

```bash
npm run analyzer -- load
```

Expected console output:
```
Wiping existing graph...
Creating nodes...
Nodes created.
Creating relationships...
Relationships created.
Completed in XXXX milliseconds
```

- [ ] Open Neo4j Browser at `http://localhost:7474`, login with credentials from `.env`, run these Cypher queries:

```cypher
// All node types and counts
MATCH (n:DbObject)
RETURN labels(n) AS labels, count(n) AS count
ORDER BY count DESC;
```

```cypher
// Package with its contained subprograms
MATCH (pkg:Package)-[:CONTAINS]->(member)
RETURN pkg.name AS package, labels(member) AS type, member.name AS subprogram;
```

```cypher
// What does PKG_HR_REPORTS depend on?
MATCH (pkg:Package {name: 'PKG_HR_REPORTS'})-[:DEPENDS_ON]->(dep)
RETURN dep.name, labels(dep);
```

```cypher
// Impact analysis: what depends on EMPLOYEES (directly or transitively)?
MATCH (t:Table {name: 'EMPLOYEES'})<-[:DEPENDS_ON*1..]-(affected)
RETURN DISTINCT affected.name, labels(affected)
ORDER BY affected.name;
```

Expected: PKG_HR_REPORTS appears with CONTAINS edges to both GET_EMPLOYEE_DETAILS (Procedure) and CALC_ANNUAL_SALARY (Function), each with DEPENDS_ON to EMPLOYEES/DEPARTMENTS/JOBS.

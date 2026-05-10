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
  console.log('Wiping existing graph...');
  await session.run('MATCH (n) DETACH DELETE n');

  const tables         = (await readCSV('../data/tables.csv'))         as CsvTable[];
  const views          = (await readCSV('../data/views.csv'))          as CsvView[];
  const dependencies   = (await readCSV('../data/dependencies.csv'))   as CsvDependency[];
  const procedures     = (await readCSV('../data/procedures.csv'))     as CsvProcedure[];
  const parentChild    = (await readCSV('../data/parent_child.csv'))   as CsvParentChild[];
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
}

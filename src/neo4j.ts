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

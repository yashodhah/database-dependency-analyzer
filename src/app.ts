import { performance } from "perf_hooks";
import { Command, CommanderError } from "commander";
import buildObjectStatistics from "./build";
import displayUsages from "./usages";
import loadIntoNeo4j from "./neo4j";

const program = new Command();

program
  .name("db-dependencies")
  .description("CLI to work with database object dependencies")
  .version("1.0.0")
  .exitOverride();

program
  .command("build")
  .description(
    "Builds the database object statistics CSV output file and associated data JSON file",
  )
  .action(async () => {
    await time(buildObjectStatistics);
  });

program
  .command("usages <object> [type]")
  .description(
    'Display all of the usages of a given database object with optional type (supports "object+type" format)',
  )
  .action((object: string, type: string) => {
    if (object.includes("+")) {
      [object, type] = object.split("+");
    }
    time(displayUsages, object.toUpperCase(), type?.toUpperCase());
  });

program
  .command("load")
  .description("Loads database objects and dependencies into Neo4j")
  .action(async () => {
    await time(loadIntoNeo4j);
  });

try {
  program.parse();

  // Show help if no arguments provided
  if (!process.argv.slice(2).length) {
    program.outputHelp();
    process.exit(0);
  }
} catch (error) {
  if (error instanceof CommanderError) {
    if (error.code === "commander.help" || error.code === "commander.version") {
      process.exit(0);
    }
    process.exit(error.exitCode || 1);
  }
  throw error;
}

// eslint-disable-next-line @typescript-eslint/ban-types
async function time(func: Function, ...args: string[]) {
  const startTime = performance.now();
  await func(...args);
  const endTime = performance.now();
  console.log(`Completed in ${Math.round(endTime - startTime)} milliseconds`);
}

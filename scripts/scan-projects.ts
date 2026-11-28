import { discover } from "../src/main/scanner/discover";
const folder = process.argv[2];
if (!folder) {
  console.error("Usage: npm run scan -- /path/to/projects");
  process.exitCode = 1;
} else
  discover(folder)
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((e) => {
      console.error(`Scan failed: ${e.message}`);
      process.exitCode = 1;
    });

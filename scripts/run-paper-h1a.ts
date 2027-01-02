import { runPaperH1aJob } from "../lib/paperH1aRun";

async function main() {
  const result = await runPaperH1aJob();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import "../env.js";
import { migrate } from "../db/index.js";
import { startConversation, handleMessage } from "../agent/orchestrator.js";
import { createInterface } from "node:readline/promises";

await migrate();
const { id, messages } = await startConversation(process.argv[2], process.env.TMS_API_KEY!);
messages.forEach((m) => console.log("AGENT:", m));
const rl = createInterface({ input: process.stdin, output: process.stdout });
while (true) {
  const t = await rl.question("YOU: ");
  if (!t) break;
  (await handleMessage(id, t)).forEach((m) => console.log("AGENT:", m));
}
process.exit(0);
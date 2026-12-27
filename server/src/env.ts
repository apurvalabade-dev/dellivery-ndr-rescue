import { config } from "dotenv";
import { fileURLToPath } from "node:url";

// Always load server/.env, whatever folder the command is run from.
// On Render there is no .env file; the values come from the service's environment variables.
config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

for (const k of ["TMS_BASE_URL", "TMS_API_KEY", "DATABASE_URL"]) {
  if (!process.env[k]) throw new Error(`Missing env var ${k} in server/.env`);
}
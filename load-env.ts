/**
 * Load env before the custom server — `node .server-run.cjs` does not auto-load `.env.local` like `next dev`.
 */
import path from "path";
import { config } from "dotenv";

config({ path: path.join(process.cwd(), ".env.local") });
config({ path: path.join(process.cwd(), ".env") });

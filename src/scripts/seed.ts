import dotenv from "dotenv";
import path from "path";
import mongoose from "mongoose";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  const { configureSafeDnsForSrv } = await import("@/lib/db");
  configureSafeDnsForSrv();
  const { runSeed } = await import("@/services/seedService");
  console.log("Running idempotent database seed for Prowider (Book My Packers)...");
  const result = await runSeed();
  console.log("Seed completed successfully:", JSON.stringify(result, null, 2));
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

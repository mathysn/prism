import { EnvError } from "@prism/shared";
import { type WorkerEnv, loadWorkerEnv } from "./env";

function loadEnvOrExit(): WorkerEnv {
  try {
    return loadWorkerEnv(process.env);
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`[worker] ${error.message}\nSee .env.example.`);
      process.exit(1);
    }
    throw error;
  }
}

const env = loadEnvOrExit();

// Media queues arrive with US-13 (photos) and US-14 (videos).
console.log(`[worker] configuration loaded (concurrency ${env.WORKER_CONCURRENCY}), no queue yet`);

import "dotenv/config";
import { compose } from "./composition.js";
import { loadEnv } from "./config/env.js";

const env = loadEnv();
const { app, prisma } = compose(env);
const server = app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  });
}

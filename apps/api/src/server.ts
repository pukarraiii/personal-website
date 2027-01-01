import "dotenv/config";
import { compose } from "./composition.js";
import { loadEnv } from "./config/env.js";

const env = loadEnv();
const { app, prisma, scheduler, refresh, media, content } = compose(env);
const server = app.listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
});
void content
  .ensureHome()
  .catch((err: unknown) => console.error("Creating the Home page failed:", err));
scheduler.start(); // publish due items and remove old Trash, once a minute

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await scheduler.stop();
      await refresh.settle();
      await media.jobs.settle();
      await prisma.$disconnect();
      process.exit(0);
    });
  });
}

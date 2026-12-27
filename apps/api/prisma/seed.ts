import "dotenv/config";
import { loadEnv } from "../src/config/env.js";
import { compose } from "../src/composition.js";
import { checkPassword } from "../src/modules/auth/password-policy.js";

// Creates the single Owner (FR-AUT-17: there is no public registration). Safe to re-run.
async function main() {
  const env = loadEnv();
  const { prisma, auth } = compose(env);
  try {
    const { OWNER_NAME: name, OWNER_EMAIL: email, OWNER_PASSWORD: password } = env;
    if (!name || !email || !password) {
      throw new Error("Set OWNER_NAME, OWNER_EMAIL and OWNER_PASSWORD in apps/api/.env first.");
    }
    const problem = checkPassword(password, email);
    if (problem) throw new Error(`OWNER_PASSWORD is not allowed: ${problem}.`);

    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) {
      console.log("Owner already exists. Nothing changed.");
      return;
    }
    if ((await prisma.user.count()) > 0) {
      throw new Error("A different account already exists. This product has one Owner.");
    }
    const ctx = await auth.$context;
    const user = await ctx.internalAdapter.createUser(
      {
        name,
        email: email.toLowerCase(),
        emailVerified: true,
        role: "owner",
      },
      { method: "admin" },
    );
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await ctx.password.hash(password),
    });
    console.log(`Owner created: ${email}. Delete OWNER_PASSWORD from apps/api/.env now.`);
    console.log(
      "Next: sign in and enrol your authenticator app. Admin access stays closed until you do.",
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});

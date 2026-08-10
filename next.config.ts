import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  /* There is an unrelated lockfile above this directory, so Next infers
     the workspace root as the home directory and warns on every dev
     boot. This must be an ABSOLUTE path: `__dirname` compiles to "." in
     the Next config, and a relative value here silently breaks page
     collection at build time with "Cannot find module for page". */
  outputFileTracingRoot: path.resolve(process.cwd()),

  /* The seeded database has to travel with the deployment, and Next
     cannot work that out on its own: it traces files it can see being
     imported, and this one is opened at runtime through a path built
     with path.join(). Without this line the build succeeds, the
     deployment boots, and every screen is empty — which is a worse
     failure than a crash because it looks like the app working. */
  outputFileTracingIncludes: {
    "/**": ["./seed/challenges.seed.db"],
  },
};

export default nextConfig;

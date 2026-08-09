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
};

export default nextConfig;

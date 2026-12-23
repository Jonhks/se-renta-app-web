import {execFileSync} from "node:child_process";
const revision=process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_SHA || execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
import type { NextConfig } from "next";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { version } = require("./package.json");

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/sw.js", headers: [
      { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      { key: "Service-Worker-Allowed", value: "/" }
    ] }];
  },
  env: {
    BUILD_REVISION:revision.slice(0,7),
    NEXT_PUBLIC_APP_VERSION: version,
  },
};

export default nextConfig;

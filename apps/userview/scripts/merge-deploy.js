import { cpSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const userviewRoot = fileURLToPath(new URL("..", import.meta.url));
const adminBuild = resolve(userviewRoot, "../admin/dist");
const userviewBuild = resolve(userviewRoot, "dist");
const deploymentAdmin = resolve(userviewBuild, "admin");

rmSync(deploymentAdmin, { recursive: true, force: true });
mkdirSync(userviewBuild, { recursive: true });
cpSync(adminBuild, deploymentAdmin, { recursive: true });

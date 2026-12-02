import { createNodeConfig } from "@campus-os/config/eslint/node";

export default createNodeConfig({
  tsconfigRootDir: import.meta.dirname,
  ignores: ["prisma.config.ts"],
});

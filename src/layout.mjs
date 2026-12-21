import { files, kit } from "./plan.mjs";
const react = { react: "19.3.1", "react-dom": "19.3.1" };
const ui = {
  clsx: "2.1.1",
  "tailwind-merge": "3.7.3",
  "lucide-react": "1.94.0",
};
const next = { next: "16.5.3", ...react };
const types = {
  "@types/node": "24.10.1",
  "@types/react": "19.3.4",
  "@types/react-dom": "19.3.0",
  typescript: "5.9.3",
};
const tailwind = { tailwindcss: "4.3.5", "@tailwindcss/postcss": "4.3.5" };
const eslint = {
  eslint: "9.39.4",
  "eslint-config-next": next.next,
  "eslint-config-prettier": "10.2.0",
};
export const tools = {
  jest: {
    jest: "30.5.2",
    "jest-environment-jsdom": "30.5.2",
    "@types/jest": "30.0.0",
    "@testing-library/react": "16.3.3",
    "@testing-library/dom": "10.4.2",
    "@testing-library/jest-dom": "8.0.0",
  },
  playwright: {
    "@playwright/test": "1.66.1",
    "@axe-core/playwright": "4.14.1",
  },
  hooks: {
    husky: "9.1.7",
    "lint-staged": "17.7.1",
    "@commitlint/cli": "21.3.0",
    "@commitlint/config-conventional": "21.3.0",
    commitizen: "6.1.0",
    "cz-conventional-changelog": "6.1.3",
  },
  prettier: { prettier: "3.10.3" },
  changesets: { "@changesets/cli": "2.31.0" },
  eslint,
};
export const webScripts = {
  dev: "next dev",
  build: "next build --webpack",
  start: "next start",
  "check-types": "tsc --noEmit",
  lint: "eslint . --max-warnings=0",
};
export const template = (name) => files(kit + "templates/" + name);
const local = (name, options) => ({
  name,
  version: "0.1.0",
  private: true,
  ...options,
});
export function layout(name, turbo) {
  const app = template("next");
  const options = {
    packageManager: "pnpm@12.29.0",
    engines: { node: ">=22.23.5" },
    scripts: { ...webScripts },
    dependencies: { ...next, ...ui },
    devDependencies: { ...types, ...tailwind },
  };
  if (!turbo)
    return {
      out: {
        ...app,
        "pnpm-workspace.yaml": template("turbo")["pnpm-workspace.yaml"].replace(
          /^packages:[\s\S]*?allowBuilds:/,
          "allowBuilds:",
        ),
      },
      pkg: local(name, options),
    };
  const out = template("turbo");
  const ts = JSON.parse(app["tsconfig.json"]);
  const base = ts.compilerOptions;
  delete base.plugins;
  delete base.paths;
  out["packages/typescript-config/package.json"] = local(
    "@repo/typescript-config",
    {},
  );
  out["packages/typescript-config/base.json"] = { compilerOptions: base };
  out["packages/eslint-config/package.json"] = local("@repo/eslint-config", {
    type: "module",
    exports: "./index.mjs",
    dependencies: eslint,
  });
  out["packages/eslint-config/index.mjs"] = app["eslint.config.mjs"];
  const eslintFile = 'export {default} from "@repo/eslint-config";\n';
  const shared = {
    "@repo/typescript-config": "workspace:*",
    "@repo/eslint-config": "workspace:*",
    ...types,
    eslint: eslint.eslint,
  };
  out["packages/ui/package.json"] = local("@repo/ui", {
    exports: {
      "./hooks/*": "./src/hooks/*.ts",
      "./components/*": "./src/components/*.tsx",
      "./lib/*": "./src/lib/*.ts",
      "./styles.css": "./src/styles/globals.css",
    },
    dependencies: { ...ui, ...react },
    devDependencies: { ...shared, ...tailwind },
    scripts: {
      lint: webScripts.lint,
      "check-types": webScripts["check-types"],
    },
  });
  out["packages/ui/tsconfig.json"] = {
    extends: "@repo/typescript-config/base.json",
    include: ["src"],
  };
  out["packages/ui/eslint.config.mjs"] = `import { resolve } from "node:path";
import config from "@repo/eslint-config";

const rootDir = resolve(import.meta.dirname, "../../apps/web");
const uiConfig = [...config, { settings: { next: { rootDir } } }];
export default uiConfig;
`;
  out["packages/ui/src/components/button.tsx"] = app[
    "src/components/ui/button.tsx"
  ].replace("@/lib/utils", "../lib/utils");
  out["packages/ui/src/lib/utils.ts"] = app["src/lib/utils.ts"];
  out["packages/ui/src/styles/globals.css"] = app[
    "src/app/globals.css"
  ].replace('@import "tailwindcss";', '@import "tailwindcss";\n@source "../";');
  const config = JSON.parse(app["components.json"]);
  config.aliases.ui = "@repo/ui/components";
  config.aliases.utils = "@repo/ui/lib/utils";
  config.tailwind.css = "../../packages/ui/src/styles/globals.css";
  out["packages/ui/components.json"] = {
    ...config,
    tailwind: { ...config.tailwind, css: "src/styles/globals.css" },
    aliases: {
      ...config.aliases,
      components: "@repo/ui/components",
      lib: "@repo/ui/lib",
      hooks: "@repo/ui/hooks",
    },
  };
  app["components.json"] = config;
  delete app["src/lib/utils.ts"];
  delete app["src/components/ui/button.tsx"];
  app["src/app/globals.css"] =
    '@import "@repo/ui/styles.css";\n@source "./";\n';
  app["src/app/page.tsx"] = app["src/app/page.tsx"].replace(
    "@/components/ui/button",
    "@repo/ui/components/button",
  );
  app["eslint.config.mjs"] = eslintFile;
  app["tsconfig.json"] = {
    ...ts,
    extends: "@repo/typescript-config/base.json",
    compilerOptions: {
      plugins: [{ name: "next" }],
      paths: { "@/*": ["./src/*"] },
    },
  };
  app["next.config.mjs"] =
    'import { resolve } from "node:path";\n' +
    app["next.config.mjs"].replace(
      "poweredByHeader:",
      'transpilePackages: ["@repo/ui"],\n  outputFileTracingRoot: resolve(import.meta.dirname, "../.."),\n  poweredByHeader:',
    );
  app["package.json"] = local("@repo/web", {
    scripts: webScripts,
    dependencies: { ...next, "@repo/ui": "workspace:*" },
    devDependencies: { ...shared, ...tailwind },
  });
  for (const [file, content] of Object.entries(app))
    out["apps/web/" + file] = content;
  const pkg = local(name, {
    ...options,
    scripts: {
      dev: "turbo run dev",
      build: "turbo run build",
      start: "pnpm --filter @repo/web start",
      lint: "turbo run lint",
      "check-types": "turbo run check-types",
    },
    dependencies: {},
    devDependencies: {
      ...types,
      ...next,
      "@repo/eslint-config": "workspace:*",
      turbo: "2.11.17",
    },
  });
  return { out, pkg };
}

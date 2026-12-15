import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

import { parseChangelog } from "./src/lib/release";

const webDir = dirname(fileURLToPath(import.meta.url));
const localVersion = readFileSync(resolve(webDir, "../VERSION"), "utf8").trim() || "dev";
const localChangelog = readFileSync(resolve(webDir, "../CHANGELOG.md"), "utf8");

// Expose /plugins/index.json with local plugin files from public/plugins.
// The frontend can discover and list them when enabled; development reads the directory live, while builds emit a static registry.
function localPluginsManifest(): Plugin {
    const pluginsDir = resolve(webDir, "public/plugins");
    const listLocalPlugins = () => {
        try {
            return readdirSync(pluginsDir)
                .filter((file) => file.endsWith(".js"))
                .sort()
                .map((file) => `/plugins/${file}`);
        } catch {
            return [];
        }
    };
    return {
        name: "local-plugins-manifest",
        configureServer(server) {
            server.middlewares.use("/plugins/index.json", (_req, res) => {
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify(listLocalPlugins()));
            });
        },
        generateBundle() {
            this.emitFile({ type: "asset", fileName: "plugins/index.json", source: JSON.stringify(listLocalPlugins()) });
        },
    };
}

// Local-only adapter for the same stateless endpoint used in production.
function studioDev(): Plugin {
    return {
        name: "ideal-studio-local",
        configureServer(server) {
            server.middlewares.use("/api/studio", async (req, res, next) => {
                if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress || "")
                    || !req.headers.origin || req.headers.origin !== "http://" + req.headers.host) {
                    res.writeHead(403).end();
                    return;
                }
                try {
                    const chunks = [];
                    for await (const chunk of req) chunks.push(chunk);
                    const publicPath = resolve(homedir(), ".ideal-issuer", "public.txt");
                    if (!process.env.IDEAL_ISSUER_PUBLIC_KEY && existsSync(publicPath)) {
                        process.env.IDEAL_ISSUER_PUBLIC_KEY = readFileSync(publicPath, "utf8").trim();
                    }
                    const handler = (await server.ssrLoadModule(resolve(webDir, "../api/studio.js"))).handleStudio;
                    const response = Object.assign(res, {
                        status(code: number) { res.statusCode = code; return this; },
                        json(value: unknown) { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(value)); },
                    });
                    await handler(Object.assign(req, {body: JSON.parse(Buffer.concat(chunks).toString())}), response);
                } catch (error) { next(error); }
            });
        },
    };
}

export default defineConfig({
    server: {
        proxy: {
            "/api/local-rvc": {
                target: "http://127.0.0.1:7866",
                rewrite: (path) => path.replace(/^\/api\/local-rvc/, ""),
            },
        },
    },
    base: process.env.VITE_BASE || "/",
    plugins: [react(), localPluginsManifest(), studioDev()],
    resolve: {
        alias: {
            "@": resolve(webDir, "src"),
        },
    },
    define: {
        __APP_VERSION__: JSON.stringify(localVersion),
        __APP_RELEASES__: JSON.stringify(parseChangelog(localChangelog)),
    },
});

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { version } = require("../extension/manifest.json");

const node = "v24.24.0";
const digests = {
    "darwin-arm64": "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14",
    "darwin-x64": "584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272",
    "win-arm64": "e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f",
    "win-x64": "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
};
const root = path.join(__dirname, "..");
const dist = path.join(root, "dist");
const cache = path.join(dist, "runtime-cache");
fs.mkdirSync(cache, { recursive: true });

function runtime(win, arch, directory) {
    const target = (win ? "win-" : "darwin-") + arch;
    const prefix = "node-" + node + "-" + target;
    const file = prefix + (win ? ".zip" : ".tar.gz");
    const archive = path.join(cache, file);
    if (!fs.existsSync(archive)) {
        execFileSync("curl", ["-fsSL", "--retry", "3", "--max-time", "180", "--proto", "=https",
            "-o", archive, "https://nodejs.org/dist/" + node + "/" + file]);
    }
    const hash = createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
    if (hash !== digests[target]) throw new Error("Node.js checksum mismatch: " + file);
    fs.mkdirSync(directory, { recursive: true });
    const files = [win ? "node.exe" : "bin/node", "LICENSE"];
    if (win) {
        execFileSync("unzip", ["-jq", archive, ...files.map(f => prefix + "/" + f), "-d", directory]);
    } else {
        execFileSync("tar", ["-xzf", archive, "-C", directory, "--strip-components=1",
            ...files.map(f => prefix + "/" + f)]);
        fs.renameSync(path.join(directory, "bin/node"), path.join(directory, "node"));
    }
}

for (const platform of ["windows", "macos"]) {
    const win = platform === "windows";
    const installer = win ? "install.cmd" : "install.command";
    const assets = [installer, "install.cjs", "host.cjs", "updater.cjs", "settings.cjs", "notes.cjs",
        "extension/manifest.json", "extension/catalog.js", "README.md"];
    const stage = fs.mkdtempSync(path.join(dist, "stage-"));
    try {
        fs.mkdirSync(path.join(stage, "extension"));
        for (const file of assets) {
            let text = fs.readFileSync(path.join(root, file), "utf8");
            if (file === "install.cmd") text = text.replace(/\r?\n/g, "\r\n");
            fs.writeFileSync(path.join(stage, file), text);
        }
        for (const arch of ["x64", "arm64"]) {
            const folder = "runtime/" + arch + "/";
            runtime(win, arch, path.join(stage, folder));
            assets.push(folder + (win ? "node.exe" : "node"), folder + "LICENSE");
        }
        for (const file of assets) {
            const target = path.join(stage, file);
            fs.chmodSync(target, file === installer || file.endsWith("/node") ? 0o755 : 0o644);
            fs.utimesSync(target, 946684800, 946684800);
        }
        const archive = path.join(dist, "anime-helper-" + platform + "-" + version + ".zip");
        fs.rmSync(archive, { force: true });
        execFileSync("zip", ["-X", archive, ...assets], { cwd: stage, env: { ...process.env, TZ: "UTC" } });
        execFileSync("unzip", ["-t", archive]);
    } finally {
        fs.rmSync(stage, { recursive: true, force: true });
    }
}

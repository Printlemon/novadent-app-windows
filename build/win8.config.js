// electron-builder settings for the Windows 7 / 8 / 8.1 version (32-bit).
// Same app code as the normal version, built on Electron 22, the last
// Electron that runs on Windows 7 and 8. It runs on 32-bit and 64-bit
// Windows. Kept as small as possible: English only, maximum compression.
//
//   npx electron-builder --win --ia32 --config build/win8.config.js

const base = require("../package.json").build;

module.exports = {
    ...base,
    electronVersion: "22.3.27",
    compression: "maximum",
    electronLanguages: ["en-US"],
    directories: { ...base.directories, output: "dist-win8" },
    files: [
        ...base.files,
        "!**/node_modules/**/*.{md,markdown,map,ts,mts,cts}",
        "!**/node_modules/**/{CHANGELOG*,README*,LICENSE.md,docs,doc,test,tests,example,examples}"
    ],
    afterPack: "build/win8-after-pack.js",
    win: {
        ...base.win,
        target: [{ target: "nsis", arch: ["ia32"] }],
        artifactName: "NOVADENT-Admin-Win8-Setup-${version}.${ext}"
    },
    // Updates come from legacy.yml, so this version only ever updates
    // to the next Windows 8 version, never to the Windows 10/11 one.
    publish: base.publish.map((p) => ({ ...p, channel: "legacy" }))
};

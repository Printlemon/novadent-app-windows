// Windows 8 build only: drops files the dashboard never uses, to make the
// installer smaller. SwiftShader is Chromium's software 3D (WebGL)
// fallback; normal page drawing doesn't need it.
const fs = require("fs");
const path = require("path");

exports.default = async function afterPack(context) {
    for (const name of ["vk_swiftshader.dll", "vk_swiftshader_icd.json", "vulkan-1.dll"]) {
        fs.rmSync(path.join(context.appOutDir, name), { force: true });
    }
};

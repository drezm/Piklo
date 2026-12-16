# Building Piklo from source

This guide is for developers who want to change Piklo or package a Windows build.

**Looking for the Windows app?** [Download Piklo-x64.zip](https://github.com/drezm/Piklo/releases/latest/download/Piklo-x64.zip), extract all files and open `Piklo.exe`. See the [Windows quick start](../README.md#getting-started) for details.

## Build on macOS

The packaging script targets Windows x64. The tested build environment is macOS with Git, Node.js 22, npm, curl, zip, unzip, FFmpeg, and ffprobe. Run the following commands in a macOS terminal.

```sh
git clone https://github.com/drezm/Piklo.git
cd Piklo
npm ci --ignore-scripts
npm test
npm run build -- --zip
```

The build downloads the Windows Electron and FFmpeg binaries, checks their SHA-256 hashes, and produces `dist/Piklo-x64.zip`. For the optional renderer tests, set `CHROMIUM` to a local Chromium executable and run `node tests/ui.cjs` after building. These tests use simulated desktop input and media.

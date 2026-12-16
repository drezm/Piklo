<p align="center">
  <img src="docs/images/piklo.png" width="100%" alt="Piklo — Screen capture for Windows">
</p>

<p align="center">
  <strong>Windows 10 &amp; 11 · x64</strong> &nbsp; / &nbsp; Portable &nbsp; / &nbsp; MIT
</p>

<p align="center">
  <a href="https://github.com/drezm/Piklo/releases/latest/download/Piklo-x64.zip"><strong>Download for Windows</strong></a> &nbsp; · &nbsp;
  <a href="https://github.com/drezm/Piklo/releases">Release notes</a> &nbsp; · &nbsp;
  <a href="#getting-started">Getting started</a> &nbsp; · &nbsp;
  <a href="#keyboard-shortcuts">Shortcuts</a> &nbsp; · &nbsp;
  <a href="#build-from-source">Build from source</a> &nbsp; · &nbsp;
  <a href="docs/README.ru.md">Руководство на русском</a>
</p>

**Piklo** lets you capture a region, mark up a detail, and copy the result without leaving the screen you're working on. Reopen a screenshot from history to move an arrow, fix a label, or adjust a magnifier. For motion, record a short GIF or a video with audio.

<p align="center">
  <img src="docs/images/annotate.png" width="100%" alt="Piklo's capture overlay with a magnifier and annotation tools on a sample screen">
  <br>
  <sub>The capture overlay with sample data. The current interface is in Russian.</sub>
</p>

## Getting started

Version 0.3.0 is the first public release. The Windows executable is unsigned and has not yet been tested on a physical Windows PC.

1. Download [Piklo-x64.zip](https://github.com/drezm/Piklo/releases/latest/download/Piklo-x64.zip) and extract the entire archive into a writable folder.
2. Launch `Piklo.exe`. Keep the accompanying folders and files beside it.
3. Press **Ctrl + Alt + 1** and drag to select a region on the monitor under your pointer.
4. Press **L** to magnify a detail or **A** to draw an arrow. Press **Ctrl + C** to copy the result.

Piklo stays in the system tray. Right-click its icon to open settings, review capture history, or quit.

## Capture and edit

| Task | Tools |
| --- | --- |
| Capture a page | Select a region, a window, or the entire monitor. Use the timer for menus or stitch scrolling captures together. |
| Explain a detail | Add numbered steps, arrows, shapes, text, highlighting, or a magnifier from 1.5× to 8×. |
| Revise a screenshot | Move, resize, reorder, or duplicate annotations. Reopen saved layers and export a new copy. |
| Work with text | Extract text locally with Windows OCR. Optionally translate it with your own DeepL key. |
| Share the result | Copy a PNG, pin it above other windows, combine images into a PDF, or upload a file to your own Cloudflare R2 bucket. |

### Record a GIF in one step

<img align="right" width="330" src="docs/images/recording.png" alt="Recording controls with the Save GIF button and trim shortcut">

Start a recording with **Ctrl + Alt + 5**, select the area, and choose **Записать GIF**. When you're done, click **Сохранить GIF** or press **Ctrl + Alt + F10**. Piklo writes the animation directly to your Pictures folder under `Piklo`.

Use the scissors button if you want to trim the recording first. The original WebM stays in history. For narrated demos, select video mode and enable your microphone, system audio, or webcam.

<br clear="right">

## Keyboard shortcuts

| Default shortcut | Action |
| --- | --- |
| Ctrl + Alt + 1 / 2 / 3 | Capture a region / monitor / window |
| Ctrl + Alt + 4 | Recognize text |
| Ctrl + Alt + 5 | Record a selection |
| Ctrl + Alt + 6 / 7 | Scrolling capture / timer |
| Ctrl + Alt + 8 / 9 | Translate / open history |
| Ctrl + Alt + F10 | Stop recording, when available |

Change capture shortcuts in **Настройки → Сочетания клавиш**. While editing, use **Tab** to cycle through objects, **F2** to edit text or numbering, and **Ctrl + Z** to undo.

## Privacy and storage

> [!IMPORTANT]
> Editable history saves the original pixels under blurred and pixelated areas on your computer. The clipboard and exported PNG contain the flattened result. To stop saving new originals, disable **Настройки → Снимки → Редактировать слои в истории**.

History is local and defaults to 30 days. Save files outside history to keep them longer. Translation and cloud uploads are optional. Piklo checks [GitHub Releases](https://github.com/drezm/Piklo/releases) at startup and every six hours. Disable automatic checks under **Настройки → О программе**. Compatible updates require a verified package signature and your confirmation before installation.

## Build from source

The packaging script targets Windows x64. The tested build environment is macOS with Node.js 22, npm, curl, zip, unzip, FFmpeg, and ffprobe.

```sh
git clone https://github.com/drezm/Piklo.git
cd Piklo
npm ci --ignore-scripts
npm test
npm run build -- --zip
```

The build downloads the Windows Electron and FFmpeg binaries, checks their SHA-256 hashes, and produces `dist/Piklo-x64.zip`. For the optional renderer tests, set `CHROMIUM` to a local Chromium executable and run `node tests/ui.cjs` after building. These tests use simulated desktop input and media.

## Credits and license

Piklo is an independent Windows application inspired by [Capso](https://github.com/lzhgus/Capso) by lzhgus. It uses Electron, Lucide, PDF.js, pdf-lib, and FFmpeg.

The application source is available under the [MIT License](LICENSE). Bundled third-party software retains its respective licenses. The Windows distribution includes the GPLv3 license and build information for [FFmpeg](https://github.com/FFmpeg/FFmpeg/commit/74e4393595).

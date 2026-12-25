# Christmas 2026 — The Midnight Gift Experience

An interactive, editorial 3D Christmas gift web experience built with **HTML5**, **CSS3**, **Vanilla ES6+ Modules**, **Three.js `0.170.0`**, and **GSAP `3.12.5`**.

---

## 1. Local Setup & Running the Website

> **Important Security Requirement:** Do **not** open `index.html` directly via `file://`.
> Browser security policies block ES module `importmap` loading, `fetch()` asset verification, and `navigator.mediaDevices.getUserMedia` (webcam access) outside a **secure context** (`http://localhost` or `https://`).

### Option A — Python Built-in Server (Recommended)
```powershell
cd "C:\Users\User\OneDrive\Documents\Project Koncay\CHRISTMAS-2026"
python -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

### Option B — VS Code Live Server
1. Open `C:\Users\User\OneDrive\Documents\Project Koncay\CHRISTMAS-2026` in VS Code.
2. Right-click `index.html` -> **Open with Live Server**.

### Option C — Node.js Static Server
```powershell
cd "C:\Users\User\OneDrive\Documents\Project Koncay\CHRISTMAS-2026"
npx serve -l 8080 .
```

### Runtime Network Note
Three.js (`0.170.0`), GSAP (`3.12.5`), and Google Fonts (`Cormorant Garamond` & `Plus Jakarta Sans`) are loaded via CDN (`jsdelivr` and `fonts.googleapis.com`), so internet access is required when loading the page.

---

## 2. Project Structure

```text
CHRISTMAS-2026/
├── index.html
├── style.css
├── main.js
├── README.md
└── assets/
    ├── audio/
    │   └── merry-christmas-please-dont-call.mp3
    └── images/
        └── photostrip-template.png
```

Original source files in the parent folder (`Christmas Gift Website Prompt .md`, `Merry Christmas Please Don't Call.mpeg`, and `Photo-strip-Template.jpeg`) remain untouched.

---

## 3. Configuration Guide (`main.js`)

- **`GREETING_CONFIG.senderName`**: Currently set to `'Zidan'`. Update this value at the top of `main.js` to change the signature on the finale greeting card.
- **`PHOTOSTRIP_CONFIG`**:
  - `canvasWidth`: `356`
  - `canvasHeight`: `952`
  - `slots`:
    - Slot 1: `{ x: 28, y: 59, width: 302, height: 233 }`
    - Slot 2: `{ x: 28, y: 315, width: 301, height: 233 }`
    - Slot 3: `{ x: 28, y: 571, width: 302, height: 234 }`
- **`ASSETS`**: Centralized manifest for all audio, image, and texture paths.

---

## 4. Asset Inventory

| Asset | Path | Format / Details | Status |
| :--- | :--- | :--- | :--- |
| Finale audio | `assets/audio/merry-christmas-please-dont-call.mp3` | MP3, 44.1 kHz, stereo, 320 kbps, 202.15 s (non-destructive copy of original `.mpeg` MP3 bitstream) | **Available** |
| Photostrip template | `assets/images/photostrip-template.png` | PNG RGBA, `356 × 952` px, transparent slots derived from copy of `Photo-strip-Template.jpeg` | **Available** |

---

## 5. Missing Asset Report & Graceful Fallbacks

The following optional assets referenced in the implementation guide are not present in the workspace. Empty placeholder files/directories were intentionally **not** created, and missing optional assets are marked `available: false` in `ASSETS` so the app avoids 404 console errors and falls back cleanly:

| Category | Expected Path | Status | Fallback Behavior |
| :--- | :--- | :--- | :--- |
| Audio | `assets/audio/christmas-background.mp3` | Missing | Ambient pre-finale music omitted cleanly |
| Audio | `assets/audio/button-click.mp3` | Missing | Silent click fallback |
| Audio | `assets/audio/calendar-wrong.mp3` | Missing | Visual shake + inline feedback only |
| Audio | `assets/audio/calendar-correct.mp3` | Missing | Visual champagne-gold glow + transition |
| Audio | `assets/audio/magic-transition.mp3` | Missing | Visual GSAP camera transition |
| Audio | `assets/audio/camera-shutter.mp3` | Missing | GSAP white screen flash |
| Audio | `assets/audio/finale.mp3` | Missing | Uses required `merry-christmas-please-dont-call.mp3` |
| Image | `assets/images/christmas-background.png` | Missing | Live Three.js 3D Midnight Winter environment |
| Image | `assets/images/ornament-decoration.png` | Missing | Procedural 3D glass & gold ornaments |
| Image | `assets/images/holly-decoration.png` | Missing | Editorial CSS rules & typography |
| Texture | `assets/textures/bark-texture.jpg` | Missing | Procedural Canvas 2D bark texture |
| Texture | `assets/textures/pine-needle-texture.png` | Missing | Multi-shade `InstancedMesh` pine needle sprigs |
| Texture | `assets/textures/floor-texture.jpg` | Missing | Procedural radial pine-black floor texture |
| Fonts | `assets/fonts/*` | Not provided | Google Fonts (`Cormorant Garamond`, `Plus Jakarta Sans`) |
| Models | `assets/models/*` | Optional / None | Procedural Three.js tree, star, and ornaments |

---

## 6. Testing Report

Verification results on a local HTTP server will be recorded here upon completion of QA.

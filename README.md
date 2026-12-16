# Snip · picture to cut file

Turn a picture into an SVG cut file for Cricut Design Space, on a phone or a computer.
Everything runs in the browser; pictures never leave the device.

- **One color**: keep the dark parts, the light parts, or the whole shape (background removed).
- **Several colors**: groups the picture into 2 to 6 colors, one layer each, with an option to stack layers so no gaps show.
- Clean up tiny bits, smooth edges, make lines bolder or thinner, set the size in inches or cm.
- Saves a real-size `.svg` (width and height in inches). iPhone: share menu, Save to Files. Chrome/Edge on a computer: a save dialog, so you can pick the Desktop. Other browsers: Downloads.

Tracing by [potrace](https://potrace.sourceforge.net/) (JavaScript port, npm `potrace` 2.1.8), bundled in `vendor/potrace.js`. Because potrace is GPL-2.0, this app is GPL-2.0 too (see LICENSE).

Tests (need Node, Playwright and a headless Chrome): `tests/engine_run.js`, `tests/ui_test.js`, `tests/fidelity.js`, `tests/svg_check.py`.

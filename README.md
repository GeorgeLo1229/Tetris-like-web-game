# Website_proejct

Minos is a Tetris-like falling-blocks game that runs in the browser. There is no build step and no server.

## Play

Open `index.html` in a browser (double-click the file, or drag it into a browser window).

## Controls

| Key | Action |
| --- | --- |
| Left / Right | Move |
| Up or X | Rotate clockwise |
| Z | Rotate counter-clockwise |
| Down | Soft drop |
| Space | Hard drop |
| C or Shift | Hold |
| P or Esc | Pause |
| R | Restart |
| M | Mute |

Clear lines to score. The level rises every 10 lines and pieces fall faster. Your best score is kept in this browser.

## Tests

The rules engine has no DOM. From the repository root:

```bash
node tests/engine.test.js
```

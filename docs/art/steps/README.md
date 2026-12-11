# Step illustrations (landing page, "מתחילים בשלושה צעדים פשוטים")

The three images in `apps/web/public/images/steps/` (a calendar, a chain link and a clock) are
original 3D renders made for 9line from the scene in `index.html`. They use only three.js
primitives and its built-in `RoomEnvironment` lighting; there are no third-party models, textures or
photos in them.

To render them again:

```sh
cd docs/art/steps
npm i --no-save three@0.170.0
python3 -m http.server 8765 --bind 127.0.0.1 &   # ES modules need http, not file://
node render.cjs ./out                             # needs Playwright's Chromium
```

`render.cjs` writes `setup.png`, `share.png` and `manage.png` at 2000 × 1600. The site uses them
resized to 1000 × 800 WebP (quality 84).

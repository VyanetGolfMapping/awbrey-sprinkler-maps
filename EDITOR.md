# Sprinkler map editor

All 18 hole pages load one shared editor: `assets/editor.js` + `assets/editor.css`.

## How it works
- A blue **Edit** button shows on the **Sprinkler ID** and **Sprinkler Spray** tabs.
- Anyone can tap Edit and drag heads/valves (ID tab) or turn 180° fans with the white knob (Spray tab). Without the passcode this is a **demo**: nothing is saved, and Done or a reload puts everything back.
- **Save** asks for the passcode once per device (remembered in localStorage; **Lock** forgets it). Then the banner reads "Editing, changes will save".
- Buttons: Save, Undo, Reset to original, Export changes / Import changes (JSON, unlocked only), Lock, Done.
- Pan and zoom still work in edit mode. Arrow keys nudge the selected head (Shift = 10x). The selected head gets a crosshair ring, and the popup shows its ID and how far it moved.
- Edits are stored as overrides `{head_id: {x, y, a}}` (page pixels; `a` = 180° fan direction in degrees) and applied over the shipped data on load. The ID tab, Spray tab and 3D view (heads and Spray drape) all draw from that data.

## Where edits are saved
- Always on the device (localStorage key `awbrey-edits-holeN`).
- Also in the shared Supabase database when it's configured. The config is at the top of `assets/editor.js` (`SUPABASE_URL`, `SUPABASE_KEY`; set the key to '' to turn the shared database off).
  - Read: `GET /rest/v1/hole_edits?hole=eq.N&select=data` (a shared row takes precedence over the device copy).
  - Passcode check: `POST /rest/v1/rpc/editor_check {p_pass}`.
  - Save: `POST /rest/v1/rpc/save_hole_edits {p_pass, p_hole, p_data}`. `{}` deletes the row (Reset to original).
  - Schema and functions: `editor-supabase-setup.sql`.
  - If the table or functions aren't there yet (404 / PGRST202 / PGRST205), the editor falls back to the local passcode check and device-only saving, and it skips the database for 10 minutes in that browser tab.

## Security
The in-page passcode check is only a SHA-256 placeholder, and anyone can read this file. Real protection is the database: anon can only SELECT, and every write goes through `save_hole_edits`, which checks the passcode server-side.

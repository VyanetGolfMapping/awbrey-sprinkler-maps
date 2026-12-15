# Per-head maintenance log

All 18 hole pages load `assets/headlog.js` (after `assets/editor.js`); it loads `assets/headlog.css` itself.

## How it works
- Tap any head (360° yellow, 180° green) or valve (red) on the Sprinkler ID tab, the Sprinkler Spray tab or in 3D. The popup has a **Maintenance log** button (also in Edit mode; a tap on the button never drags anything).
- The log sheet (bottom sheet on phones, centered on desktop) lists that head's past entries, newest first (date, name, job description), and has an **Add entry** form: Date (defaults to today), Name (remembered on the device), Job description. All three are required.
- **Demo for everyone:** anyone can fill the form, but Save asks for the passcode (same one as the editor, re-checked on the server). If the editor was already unlocked on the device, that unlock is reused. A cancelled/wrong passcode saves nothing.
- **Delete** shows only when unlocked (inline "Yes, delete / Keep" confirm).
- Saved entries are visible to everyone.

## Storage
- Shared: Blake's Supabase, table `public.head_logs`, written only via RPCs `add_head_log` / `delete_head_log` (passcode checked server-side, length limits, RLS public-read-only). Setup: `headlog-supabase-setup.sql` (run once in the SQL Editor; safe to re-run).
  - Read: `GET /rest/v1/head_logs?hole=eq.N&order=log_date.desc,created_at.desc`
- Until that SQL is run (404 / PGRST202 / PGRST205) the log quietly falls back to this device (localStorage `awbrey-headlog-holeN`) and shows "Saved on this device only". It starts using the shared table automatically once the SQL has run (entries saved on a device before that stay on that device).
- Config: defaults come from `SprinklerEditor.config`; override with `window.AWBREY_HEADLOG_CONFIG`.

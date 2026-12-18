# Chain Shock: supply chain resilience game

A browser game and simulator built on one generic node and edge resilience engine (TTS, TTR, exposure, loss).
Everything runs in the visitor's browser. No server, login or database.

- index.html: the game (steel plant, coastal refinery, tablet maker; 8 quarters)
- simulator.html: the full model with editable data, rankings and mitigation levers
- engine.js: the engine
- preset_steel.js, preset_others.js: the industry presets (made up test data, modelled on Indian plants)

## Put it online for free

GitHub Pages:
1. Sign in at github.com and create a new public repository, for example chain-shock.
2. Click "uploading an existing file" and drag in all the files from this folder. Commit.
3. Open Settings, then Pages. Under Branch choose main and the root folder, then Save.
4. After a minute the game is live at https://YOUR-USERNAME.github.io/chain-shock/

Vercel (alternative):
1. Sign in at vercel.com with GitHub.
2. Add New, Project, import the repository above, keep the defaults (no build step), Deploy.

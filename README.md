# Chain Shock: supply chain resilience game

Players describe their own plant's supply chain (steel plant, coastal refinery or tablet maker), invest a budget to remove bottlenecks, respond to warned risks each quarter, face surprise risks, and are scored every quarter on resilience, customer service and money. Four quarters make a yearly score out of 400, and players are ranked on a leaderboard.

Files:
- index.html: the game
- simulator.html: the full model with editable data, rankings and mitigation levers
- engine.js: the generic node and edge resilience engine (TTS, TTR, exposure, loss, day by day simulation)
- preset_steel.js, preset_others.js: starting chains (made up test data modelled on Indian plants)
- leaderboard.js: switch on a shared leaderboard (optional)

Everything is calculated in the player's browser. Without a shared leaderboard, scores are kept in each browser.

## Scoring (fixed for every player)
- Resilience, 40 percent: average output at the constraint from the first failure until 10 days after the last one ends.
- Customer service, 30 percent: share of customer demand delivered in the quarter.
- Money, 30 percent: loss avoided against the player's own unprotected chain minus what they spent, in days of margin. 50 points for breaking even, 5 points for each day gained or lost, between 0 and 100.
- Players with the same game code face the same events, so the ranking is fair.

## Put it online for free (GitHub Pages)
1. Sign in at github.com, create a public repository (for example chain-shock).
2. Click "uploading an existing file", drag in all files from this folder, Commit changes.
3. Settings, Pages, Deploy from a branch, main, / (root), Save.
4. After a minute or two it is live at https://YOUR-USERNAME.github.io/chain-shock/
To update, upload the changed file with the same name.

## Switch on the shared leaderboard (free, about 10 minutes)
1. Create a free account at supabase.com and a new project (any name, a database password, the nearest region such as Mumbai).
2. Open SQL Editor, paste this and click Run:

```sql
create table scores (
  id bigint generated always as identity primary key,
  created_at timestamptz default now(),
  name text not null,
  game_code text not null,
  industry text not null,
  score int not null,
  profit_cr numeric,
  resilience int,
  grade text
);
alter table scores enable row level security;
create policy "anyone can read" on scores for select using (true);
create policy "anyone can add" on scores for insert with check (true);
```

3. Open Project Settings, API. Copy the Project URL and the anon public key.
4. Paste them into leaderboard.js (URL and KEY), then upload leaderboard.js to the GitHub repository again.
5. Every finished game now appears on the shared leaderboard for its game code and plant.

The anon key is meant to be public. The policies above only let people read scores and add new ones.

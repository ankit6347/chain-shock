// Shared leaderboard. Leave URL and KEY empty to keep scores in each player's browser only.
// To share scores across players, create a free Supabase project and paste its URL and anon key here (see README.md).
window.CS_LEADERBOARD = {
  URL: "",
  KEY: ""
};

window.Board = (function () {
  const cfg = window.CS_LEADERBOARD || {};
  const on = !!(cfg.URL && cfg.KEY);
  const H = () => ({ apikey: cfg.KEY, Authorization: "Bearer " + cfg.KEY, "Content-Type": "application/json" });
  async function post(rec) {
    if (!on) return false;
    try {
      const r = await fetch(cfg.URL.replace(/\/$/, "") + "/rest/v1/scores", { method: "POST", headers: Object.assign(H(), { Prefer: "return=minimal" }), body: JSON.stringify(rec) });
      return r.ok;
    } catch (e) { return false; }
  }
  async function list(code, industry) {
    if (!on) return null;
    try {
      const q = "?game_code=eq." + encodeURIComponent(code) + "&industry=eq." + encodeURIComponent(industry) + "&order=score.desc&limit=100";
      const r = await fetch(cfg.URL.replace(/\/$/, "") + "/rest/v1/scores" + q, { headers: H() });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }
  }
  return { post, list, on };
})();

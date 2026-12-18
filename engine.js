// Generic supply chain resilience engine (static ranking + day by day simulation)
// Units: every stock is in days of that node's own normal output.
(function (root) {
  const ARCH = {
    SRC: "Source", PASS: "Shared passage", BUF: "Buffer", CONV: "Converging transformation",
    DIV: "Diverging transformation", SUP: "Support", DIST: "Distribution", SINK: "Demand sink"
  };
  const BIG = 999;

  function prep(model) {
    const P_settings = model.settings || {};
    const nodes = model.nodes.map(n => Object.assign({
      stockAvg: 0, stockLow: 0, stockMax: 0, passage: "", catchup: 0.05, cap: 1, normal: 1
    }, n));
    const idx = {};
    nodes.forEach((n, i) => { idx[n.id] = i; });
    const links = model.links.map(l => Object.assign({ dep: 1 }, l));
    // default split: equal among parents of the "from" node
    const outCount = {};
    links.forEach(l => { outCount[l.from] = (outCount[l.from] || 0) + 1; });
    links.forEach(l => { if (l.split == null || l.split === "") l.split = 1 / outCount[l.from]; });
    nodes.forEach(n => {
      n.stockMax = Math.max(n.stockMax || 0, n.stockAvg || 0);
      n.stockLow = Math.min(n.stockLow == null ? n.stockAvg : n.stockLow, n.stockAvg || 0);
      n.util = n.cap > 0 ? n.normal / n.cap : 0;
      // spare capacity used to catch up, derived from capacity and normal output
      if (P_settings && P_settings.constraint === n.id) { n.catchup = +(P_settings.constraintCatchup || 0); return; }
      n.catchup = n.catchupOverride != null ? +n.catchupOverride : Math.min(0.3, Math.max(0, n.util > 0 ? 1 / n.util - 1 : 0));
    });
    const parents = nodes.map(() => []), children = nodes.map(() => []);
    links.forEach(l => {
      const a = idx[l.from], b = idx[l.to];
      if (a == null || b == null) return;
      parents[a].push({ i: b, dep: +l.dep, split: +l.split });
      children[b].push({ i: a, dep: +l.dep, split: +l.split });
    });
    return { nodes, idx, links, parents, children, scen: model.scen || {}, settings: model.settings || {} };
  }

  function validate(model) {
    const issues = [];
    const ids = new Set();
    model.nodes.forEach(n => {
      if (ids.has(n.id)) issues.push("Node ID " + n.id + " is used twice.");
      ids.add(n.id);
      if (!ARCH[n.arch]) issues.push("Node " + n.id + " has no valid type.");
      if (n.stockMax != null && n.stockAvg != null && +n.stockAvg > +n.stockMax && +n.stockMax > 0) issues.push("Node " + n.id + ": average stock is above storage capacity.");
      if (n.passage && !model.nodes.find(m => m.id === n.passage)) issues.push("Node " + n.id + " uses a shared passage that does not exist.");
    });
    model.links.forEach(l => {
      if (!ids.has(l.from) || !ids.has(l.to)) issues.push("Link " + l.from + " to " + l.to + " points to a missing node.");
    });
    const sinks = model.nodes.filter(n => n.arch === "SINK");
    if (sinks.length === 0) issues.push("There is no Demand sink node.");
    model.nodes.forEach(n => {
      if (n.arch === "PASS" || n.arch === "SRC" || n.arch === "SUP") return;
      if (!model.links.find(l => l.to === n.id)) issues.push("Node " + n.id + " has no input link.");
    });
    return issues;
  }

  function suggestConstraint(model) {
    const P = prep(model);
    let best = null;
    P.nodes.forEach(n => {
      if (n.arch !== "CONV" && n.arch !== "DIV") return;
      if (!best || n.util > best.util) best = n;
    });
    return best ? best.id : null;
  }

  function topo(P) {
    const n = P.nodes.length, indeg = new Array(n).fill(0), order = [];
    P.parents.forEach((ps) => ps.forEach(p => { indeg[p.i]++; }));
    const q = [];
    indeg.forEach((d, i) => { if (d === 0) q.push(i); });
    while (q.length) {
      const i = q.shift(); order.push(i);
      P.parents[i].forEach(p => { if (--indeg[p.i] === 0) q.push(p.i); });
    }
    if (order.length < n) for (let i = 0; i < n; i++) if (order.indexOf(i) < 0) order.push(i);
    return order;
  }

  function reach(P, s) {
    const seen = new Set(), st = [s];
    while (st.length) {
      const i = st.pop();
      P.parents[i].forEach(p => { if (!seen.has(p.i)) { seen.add(p.i); st.push(p.i); } });
    }
    return seen;
  }

  // all paths along parents from a to a node satisfying stop(i)
  function paths(P, a, stop, limit) {
    const out = [];
    function dfs(i, path, links) {
      if (out.length >= (limit || 300)) return;
      if (path.length > 1 && stop(i)) { out.push({ nodes: path.slice(), links: links.slice() }); return; }
      P.parents[i].forEach(p => {
        if (path.indexOf(p.i) >= 0) return;
        path.push(p.i); links.push(p); dfs(p.i, path, links); path.pop(); links.pop();
      });
    }
    dfs(a, [a], []);
    return out;
  }

  // time until a sequence of buffers is used up, drained at rate lost*mult, reduced to (1-b) after sw days
  function ttsSeq(bufs, lost, b, sw) {
    let t = 0;
    for (const bf of bufs) {
      let rem = bf.days;
      if (rem <= 0) continue;
      while (rem > 1e-9) {
        const before = t < sw;
        const rate = lost * bf.mult * (before ? 1 : (1 - b));
        if (rate <= 1e-9) return BIG;
        if (before) {
          const cap = rate * (sw - t);
          if (rem <= cap) { t += rem / rate; rem = 0; } else { rem -= cap; t = sw; }
        } else { t += rem / rate; rem = 0; }
        if (t >= BIG) return BIG;
      }
    }
    return Math.min(BIG, t);
  }

  function lostDays(sc, tts, ttr, b, sw) {
    if (tts >= ttr) return 0;
    const pre = Math.max(0, Math.min(ttr, sw) - Math.min(tts, sw));
    const post = Math.max(0, ttr - Math.max(tts, sw));
    return sc * pre + sc * (1 - b) * post;
  }

  function own(n) { return (n.arch === "BUF" || n.arch === "PASS") ? 0 : (n.stockLow || 0); }
  function free(n) { return Math.max(0, (n.stockMax || 0) - (n.stockAvg || 0)); }

  // structural impact of node k on the constraint c (before applying scenario numbers)
  function structure(P, k, c, sets) {
    const nk = P.nodes[k];
    if (k === c) return { cls: "Constraint", options: [{ bufs: [], share: 1 }] };
    if (sets.up.has(k)) {
      const ps = paths(P, k, i => i === c);
      const groups = {};
      ps.forEach(p => {
        const bufs = [];
        let m = 1;
        if (own(nk) > 0) bufs.push({ days: own(nk), mult: 1, node: nk.id });
        for (let j = 0; j < p.links.length; j++) {
          m *= p.links[j].dep;
          const node = p.nodes[j + 1];
          if (node !== c && P.nodes[node].stockLow > 0) bufs.push({ days: P.nodes[node].stockLow, mult: m, node: P.nodes[node].id });
        }
        const first = p.nodes[1];
        const opt = { bufs, share: m, via: p.nodes.map(i => P.nodes[i].id) };
        if (!groups[first]) groups[first] = []; groups[first].push(opt);
      });
      const options = [];
      let total = 0;
      Object.keys(groups).forEach(g => {
        const best = groups[g].reduce((a, o) => (o.share > a.share ? o : a));
        total += best.share; groups[g].forEach(o => options.push(o));
      });
      return { cls: "Upstream", options, totalShare: Math.min(1, total) };
    }
    if (sets.down.has(k)) {
      const ps = paths(P, c, i => i === k);
      const options = ps.map(p => {
        const bufs = []; let q = 1;
        for (let j = 0; j < p.nodes.length - 1; j++) {
          const node = P.nodes[p.nodes[j]];
          if (free(node) > 0) bufs.push({ days: free(node), mult: q, node: node.id, free: true });
          q *= p.links[j].split;
        }
        return { bufs: bufs.map(b => ({ days: b.days, mult: q, node: b.node, free: true })), share: q, via: p.nodes.map(i => P.nodes[i].id) };
      });
      const total = Math.min(1, options.reduce((a, o) => a + o.share, 0));
      return { cls: "Downstream", options, totalShare: total };
    }
    // side feeder of a downstream node
    const ps = paths(P, k, i => sets.down.has(i));
    const options = [];
    ps.forEach(p => {
      const bufs = []; let m = 1;
      if (own(nk) > 0) bufs.push({ days: own(nk), mult: 1, node: nk.id });
      for (let j = 0; j < p.links.length; j++) {
        m *= p.links[j].dep;
        const node = p.nodes[j + 1];
        if (j < p.links.length - 1 && P.nodes[node].stockLow > 0) bufs.push({ days: P.nodes[node].stockLow, mult: m, node: P.nodes[node].id });
      }
      const d = p.nodes[p.nodes.length - 1];
      paths(P, c, i => i === d).forEach(pc => {
        let q = 1; const fb = [];
        for (let j = 0; j < pc.nodes.length - 1; j++) {
          const node = P.nodes[pc.nodes[j]];
          if (free(node) > 0) fb.push({ d: free(node), node: node.id });
          q *= pc.links[j].split;
        }
        options.push({ bufs: bufs.concat(fb.map(x => ({ days: x.d, mult: m * q, node: x.node, free: true }))), share: m * q, via: p.nodes.map(i => P.nodes[i].id) });
      });
    });
    const total = Math.min(1, options.reduce((a, o) => Math.max(a, o.share), 0));
    return { cls: "Side feeder", options, totalShare: total };
  }

  function productProtection(P, from, includeOwn) {
    const sinks = new Set(P.nodes.map((n, i) => n.arch === "SINK" ? i : -1).filter(i => i >= 0));
    if (sinks.has(from)) return 0;
    const ps = paths(P, from, i => sinks.has(i));
    if (!ps.length) return 0;
    let best = BIG;
    ps.forEach(p => {
      let s = includeOwn ? own(P.nodes[from]) : 0;
      for (let j = 1; j < p.nodes.length - 1; j++) s += P.nodes[p.nodes[j]].stockLow || 0;
      best = Math.min(best, s);
    });
    return best;
  }

  function evalNode(P, k, c, sets, sc, bk, override, viaPass) {
    const n = P.nodes[k];
    const st = structure(P, k, c, sets);
    if (viaPass && own(n) > 0) st.options.forEach(o => { if (o.bufs.length && o.bufs[0].days === own(n) && o.bufs[0].mult === 1) o.bufs = o.bufs.slice(1); });
    let lost = +sc.lost, ttr = +sc.ttr, b = +bk.share || 0, sw = +bk.sw || 0;
    if (override) { if (override.lost != null) lost = override.lost; if (override.ttr != null) ttr = override.ttr; if (override.b != null) b = override.b; if (override.sw != null) sw = override.sw; }
    const groups = {};
    st.options.forEach(o => {
      let bufs = o.bufs;
      if (override && override.extraDays && bufs.length) bufs = [Object.assign({}, bufs[0], { days: bufs[0].days + override.extraDays })].concat(bufs.slice(1));
      const t = st.cls === "Constraint" ? 0 : ttsSeq(bufs, lost, b, sw);
      const g = (o.via && o.via.length > 1) ? (st.cls === "Upstream" ? o.via[o.via.length - 2] : o.via[1]) : "_";
      if (!groups[g] || t < groups[g].t || (t === groups[g].t && o.share > groups[g].o.share)) groups[g] = { t, o, firstBuf: bufs[0] || null };
    });
    let tts = BIG, bestOpt = null, ld = 0, shareSum = 0;
    const gl = Object.values(groups);
    const scale = st.cls === "Side feeder" ? 1 : 1;
    let firstBuf = null;
    gl.forEach(g => { if (g.t < tts) { tts = g.t; bestOpt = g.o; firstBuf = g.firstBuf; } });
    if (st.cls === "Constraint") { shareSum = 1; ld = lostDays(lost, 0, ttr, b, sw); }
    else if (st.cls === "Side feeder") {
      const g = gl.reduce((a, x) => (!a || x.o.share > a.o.share ? x : a), null);
      if (g) { shareSum = g.o.share; ld = lostDays(lost * g.o.share, g.t, ttr, b, sw); }
    } else {
      gl.forEach(g => { shareSum += g.o.share; });
      const norm = shareSum > 1 ? 1 / shareSum : 1;
      gl.forEach(g => { ld += lostDays(lost * g.o.share * norm, g.t, ttr, b, sw); });
      shareSum = Math.min(1, shareSum);
    }
    const share = shareSum;
    const shortfall = lost * share;
    const effTtr = b >= 1 ? Math.min(ttr, sw) : ttr;
    const exposure = Math.max(0, effTtr - tts);
    let custProt;
    if (st.cls === "Upstream" || st.cls === "Constraint") custProt = productProtection(P, c, true);
    else custProt = productProtection(P, k, true);
    const ttsCust = n.arch === "SINK" ? 0 : (st.cls === "Upstream" ? (tts >= BIG ? BIG : tts + custProt) : (st.cls === "Constraint" ? custProt : custProt));
    return { cls: st.cls, firstBuf: firstBuf ? { node: firstBuf.node, free: !!firstBuf.free } : null, tts, ttr: effTtr, exposure, lostDays: ld, shortfall, share, via: bestOpt ? bestOpt.via : [], ttsCust: Math.min(BIG, ttsCust) };
  }

  function analyse(model, which, overrides) {
    const P = prep(model);
    const cId = model.settings.constraint || suggestConstraint(model);
    const c = P.idx[cId];
    const sets = { up: new Set(), down: reach(P, c) };
    P.nodes.forEach((n, i) => { if (i !== c && reach(P, i).has(c)) sets.up.add(i); });
    const out = P.nodes.length ? [] : [];
    const perDay = +model.settings.outputPerDay || 0, val = +model.settings.valuePerUnit || 0;
    P.nodes.forEach((n, k) => {
      const sc = (P.scen[n.id] || {})[which] || { lost: 0, ttr: 0 };
      const bk = (P.scen[n.id] || {}).backup || { share: 0, sw: 0 };
      const ov = overrides && overrides[n.id];
      let r;
      if (n.arch === "PASS") {
        const members = P.nodes.map((m, i) => m.passage === n.id ? i : -1).filter(i => i >= 0);
        r = { cls: "Shared passage", tts: BIG, ttr: +sc.ttr, exposure: 0, lostDays: 0, shortfall: 0, share: 0, via: [], ttsCust: BIG };
        members.forEach(mi => {
          const e = evalNode(P, mi, c, sets, sc, bk, ov, true);
          if (e.tts < r.tts) { r.tts = e.tts; r.via = [n.id].concat(e.via); r.ttsCust = e.ttsCust; }
          if (e.lostDays > r.lostDays) { r.lostDays = e.lostDays; r.shortfall = e.shortfall; r.share = e.share; }
          r.exposure = Math.max(r.exposure, e.exposure);
        });
        if (b0(bk) >= 1) r.ttr = Math.min(+sc.ttr, +bk.sw);
      } else if (n.arch === "SINK") {
        const lost = +sc.lost || 0;
        r = { cls: "Demand sink", tts: 0, ttr: +sc.ttr || 0, exposure: +sc.ttr || 0, shortfall: lost, share: 1, via: [], ttsCust: 0,
          lostDays: lostDays(lost, productBlockDays(P, c, sets), +sc.ttr || 0, +bk.share || 0, +bk.sw || 0) };
        r.tts = productBlockDays(P, c, sets) / Math.max(lost, 1e-9);
        r.tts = Math.min(BIG, r.tts);
        r.exposure = Math.max(0, r.ttr - r.tts);
        r.lostDays = lostDays(lost, r.tts, r.ttr, +bk.share || 0, +bk.sw || 0);
      } else {
        r = evalNode(P, k, c, sets, sc, bk, ov);
      }
      r.id = n.id; r.name = n.name; r.arch = n.arch; r.stage = n.stage;
      r.lostUnits = r.lostDays * perDay;
      r.loss = r.lostUnits * val;
      out.push(r);
    });
    const maxLoss = Math.max(0, ...out.map(r => r.loss));
    out.forEach(r => { r.rei = maxLoss > 0 ? r.loss / maxLoss : 0; r.band = r.rei >= 0.6 ? "High" : r.rei >= 0.25 ? "Medium" : r.rei > 0 ? "Low" : "None"; });
    const ranked = out.slice().sort((a, b) => b.loss - a.loss || a.tts - b.tts);
    ranked.forEach((r, i) => { r.rank = i + 1; });
    return { constraint: cId, results: out, ranked, sets: { up: [...sets.up].map(i => P.nodes[i].id), down: [...sets.down].map(i => P.nodes[i].id) } };
  }
  function b0(bk) { return +bk.share || 0; }

  // free space between constraint and sinks (demand drop blocks the plant once yards are full)
  function productBlockDays(P, c, sets) {
    const sinks = P.nodes.map((n, i) => n.arch === "SINK" ? i : -1).filter(i => i >= 0);
    let best = BIG;
    sinks.forEach(s => paths(P, c, i => i === s).forEach(p => {
      let f = 0; for (let j = 0; j < p.nodes.length - 1; j++) f += free(P.nodes[p.nodes[j]]);
      best = Math.min(best, f);
    }));
    return best >= BIG ? 0 : best;
  }

  // day by day simulation; failures: [{node, start, lost, dur, share, sw}]
  function simulate(model, failures, opts) {
    opts = opts || {};
    const P = prep(model);
    const H = opts.horizon || 180;
    const cId = model.settings.constraint || suggestConstraint(model);
    const c = P.idx[cId];
    const N = P.nodes.length, order = topo(P);
    const isSink = P.nodes.map(n => n.arch === "SINK");
    const start = opts.start === "low" ? "stockLow" : "stockAvg";
    const S0 = P.nodes.map(n => n.stockAvg || 0);
    let stock = P.nodes.map(n => Math.min(n.stockMax || 0, n[start] || 0));
    if (opts.startStocks) stock = stock.map((s, i) => opts.startStocks[P.nodes[i].id] != null ? Math.min(P.nodes[i].stockMax, opts.startStocks[P.nodes[i].id]) : s);
    let drawPrev = P.nodes.map(() => 1);
    const fails = (failures || []).filter(f => f && P.idx[f.node] != null).map(f => Object.assign({}, f, { i: P.idx[f.node] }));
    const rec = { day: [], plant: [], service: [], stocks: {}, out: {} };
    P.nodes.forEach(n => { rec.stocks[n.id] = []; rec.out[n.id] = []; });
    const minOut = P.nodes.map(() => 1), firstEmpty = P.nodes.map(() => null);
    for (let t = 1; t <= H; t++) {
      const a = P.nodes.map(() => 1);
      fails.forEach(f => {
        if (t >= f.start && t < f.start + f.dur) {
          const v = (f.share > 0 && t >= f.start + f.sw) ? 1 - f.lost * (1 - f.share) : 1 - f.lost;
          a[f.i] = Math.min(a[f.i], v);
        }
      });
      const effA = P.nodes.map((n, i) => {
        if (n.passage && P.idx[n.passage] != null) {
          const pi = P.idx[n.passage];
          return Math.min(a[i], a[pi] >= 0.999 ? 9 : a[pi]);
        }
        return a[i];
      });
      const pot = new Array(N).fill(0), D = new Array(N).fill(0), out = new Array(N).fill(0);
      const nmLim = new Array(N).fill(9), feas = new Array(N).fill(9), feasNM = new Array(N).fill(9), potCap = new Array(N).fill(0), pot0 = new Array(N).fill(0);
      let dem = 0, served = 0;
      for (let it = 0; it < 6; it++) {
      // pass 1, parents first: how much each node could hand on today (demand potential)
      pot.fill(0); D.fill(0);
      order.slice().reverse().forEach(k => {
        const n = P.nodes[k];
        if (n.arch === "PASS") return;
        if (isSink[k]) { potCap[k] = effA[k]; pot[k] = Math.min(effA[k], feas[k]); return; }
        let d = 0; P.parents[k].forEach(p => { d += p.split * (p.dep < 0.999 ? Math.min(potCap[p.i], feasNM[p.i]) : pot[p.i]); });
        if (!P.parents[k].length) d = 1;
        D[k] = d;
        const absorb = (n.stockMax || 0) > 0 ? n.stockMax - stock[k] + d : d;
        potCap[k] = Math.max(0, Math.min(effA[k] * (1 + (+n.catchup || 0)), absorb));
        pot[k] = Math.min(potCap[k], feas[k]);
        if ((n.stockMax || 0) > 0) { const tg = Math.max(1, d + 0.5 * (S0[k] - stock[k])); pot[k] = Math.min(pot[k], tg); potCap[k] = Math.min(potCap[k], tg); }
      });
      out.fill(0); dem = 0; served = 0;
      order.forEach(k => {
        const n = P.nodes[k];
        if (n.arch === "PASS") { out[k] = 0; return; }
        // inputs with dependency 1 are all needed (weakest one limits); inputs below 1 form a mix that adds up
        let inLim = 9, mixDep = 0, mixSum = 0, mustLim = 9;
        P.children[k].forEach(ch => {
          if (P.nodes[ch.i].arch === "PASS") return;
          const cn = P.nodes[ch.i];
          const cutByPass = cn.passage && P.idx[cn.passage] != null && a[P.idx[cn.passage]] < 0.999;
          const onHand = (cn.arch === "BUF" || cn.arch === "DIST" || cutByPass) ? Math.min(stock[ch.i] + out[ch.i], effA[ch.i] * (1 + (+cn.catchup || 0)) * Math.max(1, D[ch.i])) : stock[ch.i] + out[ch.i];
          if (ch.dep >= 0.999) { const avail = onHand / Math.max(D[ch.i], 0.05) * pot[k]; inLim = Math.min(inLim, Math.min(2, avail)); mustLim = Math.min(mustLim, Math.min(2, avail)); }
          else { const pk = Math.min(potCap[k], feasNM[k]); const avail = onHand / Math.max(D[ch.i], 0.05) * pk; mixDep += ch.dep; mixSum += ch.dep * Math.min(Math.max(1, pk), avail); }
        });
        if (mixDep > 0) inLim = Math.min(inLim, mixSum + Math.max(0, 1 - mixDep) * Math.max(1, Math.min(potCap[k], feasNM[k])));
        if (isSink[k]) {
          const d = effA[k];
          out[k] = Math.max(0, Math.min(d, inLim)); nmLim[k] = d;
          dem += d; served += out[k];
          return;
        }
        const capT = effA[k] * (1 + (+n.catchup || 0));
        let space, target;
        if ((n.stockMax || 0) > 0) {
          space = n.stockMax - stock[k] + D[k];
          target = Math.max(1, D[k] + 0.5 * (S0[k] - stock[k]));
        } else { space = D[k]; target = D[k]; }
        out[k] = Math.max(0, Math.min(capT, inLim, target, space));
        nmLim[k] = Math.max(0, Math.min(capT, mustLim, target, space));
      });
        if (it === 0) for (let k = 0; k < N; k++) pot0[k] = pot[k];
        let changed = false;
        for (let k = 0; k < N; k++) { if (out[k] < feas[k] - 1e-6 || nmLim[k] < feasNM[k] - 1e-6) { changed = true; } feas[k] = Math.min(feas[k], out[k] + 1e-9); feasNM[k] = Math.min(feasNM[k], nmLim[k] + 1e-9); }
        if (!changed) break;
      }
      const draw = new Array(N).fill(0);
      P.nodes.forEach((n, j) => { P.parents[j].forEach(p => { draw[j] += p.split * out[p.i]; }); });
      P.nodes.forEach((n, j) => {
        if (isSink[j] || n.arch === "PASS") return;
        const ns = stock[j] + out[j] - draw[j];
        stock[j] = (n.stockMax || 0) > 0 ? Math.min(n.stockMax, Math.max(0, ns)) : 0;
        if ((n.stockMax || 0) > 0 && stock[j] <= 0.01 && firstEmpty[j] == null) firstEmpty[j] = t;
        if (P.parents[j].length === 0) draw[j] = 1;
      });
      drawPrev = draw.map((d, j) => P.parents[j].length ? d : 1);
      rec.day.push(t);
      rec.plant.push(out[c]);
      rec.service.push(dem > 0 ? served / dem : 1);
      P.nodes.forEach((n, i) => {
        rec.stocks[n.id].push(stock[i]);
        const v = n.arch === "PASS" ? a[i] : (isSink[i] ? (effA[i] > 0 ? out[i] / effA[i] : 1) : out[i]);
        rec.out[n.id].push(v);
        minOut[i] = Math.min(minOut[i], n.arch === "PASS" ? a[i] : v);
      });
    }
    const s0 = fails.length ? Math.min(...fails.map(f => f.start)) : null;
    const below = rec.plant.map((v, i) => v < 0.995 ? rec.day[i] : null).filter(v => v != null);
    const sb = rec.service.map((v, i) => v < 0.995 ? rec.day[i] : null).filter(v => v != null);
    const sumPlant = rec.plant.reduce((a, b) => a + b, 0);
    const lostDaysNet = Math.max(0, H - sumPlant);
    const perDay = +model.settings.outputPerDay || 0, val = +model.settings.valuePerUnit || 0;
    let firstOut = null;
    P.nodes.forEach((n, i) => { if (firstEmpty[i] != null && (!firstOut || firstEmpty[i] < firstOut.day)) firstOut = { id: n.id, name: n.name, day: firstEmpty[i] }; });
    const status = {};
    P.nodes.forEach((n, i) => {
      const failed = fails.some(f => f.i === i);
      status[n.id] = { status: failed ? "Failed" : (minOut[i] < 0.995 ? "Affected" : "Normal"), low: Math.min(1, minOut[i]) };
    });
    return {
      constraint: cId, rec, status, firstOut,
      metrics: {
        timeToImpact: s0 == null ? null : (below.length ? below[0] - s0 : null),
        timeToCustomer: s0 == null ? null : (sb.length ? sb[0] - s0 : null),
        timeToRecover: s0 == null ? null : (below.length ? (below[below.length - 1] >= H ? null : below[below.length - 1] + 1 - s0) : 0),
        beyondHorizon: below.length ? below[below.length - 1] >= H : false,
        lowest: Math.min(1, ...rec.plant), lowestService: Math.min(1, ...rec.service),
        daysReduced: below.length, lostDays: lostDaysNet,
        lostUnits: lostDaysNet * perDay, loss: lostDaysNet * perDay * val
      }
    };
  }

  // mitigation levers tested on one node
  const LEVERS = [
    { key: "stock", name: "More stock or storage (+7 days)", ov: (sc, bk) => ({ extraDays: 7 }) },
    { key: "fasterBackup", name: "Faster backup (half the switch days)", ov: (sc, bk) => ({ sw: (+bk.sw || 0) / 2 }) },
    { key: "biggerBackup", name: "Bigger backup (+25 points of cover)", ov: (sc, bk) => ({ b: Math.min(1, (+bk.share || 0) + 0.25), sw: (+bk.share || 0) > 0 ? +bk.sw : Math.max(+bk.sw || 0, 14) }) },
    { key: "parallel", name: "Spare parallel capacity (one third less capacity lost)", ov: (sc) => ({ lost: (+sc.lost) * 2 / 3 }) },
    { key: "repair", name: "Faster repair (30 percent shorter TTR)", ov: (sc) => ({ ttr: (+sc.ttr) * 0.7 }) }
  ];

  function mitigate(model, which, nodeId, costs) {
    const base = analyse(model, which).results.find(r => r.id === nodeId);
    const sc = (model.scen[nodeId] || {})[which] || {};
    const bk = (model.scen[nodeId] || {}).backup || {};
    return LEVERS.map(L => {
      const ov = {}; ov[nodeId] = L.ov(sc, bk);
      const r = analyse(model, which, ov).results.find(x => x.id === nodeId);
      const saved = Math.max(0, base.loss - r.loss);
      const cost = costs && costs[nodeId] && costs[nodeId][L.key] != null ? +costs[nodeId][L.key] : null;
      return { key: L.key, name: L.name, newLoss: r.loss, saved, cost, perRupee: cost ? saved / cost : null, override: ov[nodeId] };
    }).sort((a, b) => (b.perRupee != null && a.perRupee != null ? b.perRupee - a.perRupee : b.saved - a.saved));
  }

  // apply best lever to top node repeatedly; returns the sequence of rankings
  function bottleneckShift(model, which, steps, costs) {
    let m = JSON.parse(JSON.stringify(model));
    const seq = [];
    for (let s = 0; s < steps; s++) {
      const a = analyse(m, which);
      const top = a.ranked[0];
      if (!top || top.loss <= 0) { seq.push({ top: null, total: 0, ranked: a.ranked }); break; }
      const opts = mitigate(m, which, top.id, costs).filter(o => o.saved > 0);
      seq.push({ top: top.id, topName: top.name, total: a.ranked.reduce((x, r) => x + r.loss, 0), ranked: a.ranked, applied: opts[0] ? opts[0].name : null });
      if (!opts[0]) break;
      applyOverride(m, which, top.id, opts[0].override);
    }
    return seq;
  }

  function applyOverride(m, which, id, ov) {
    const sc = m.scen[id][which], bk = m.scen[id].backup = m.scen[id].backup || { share: 0, sw: 0 };
    if (ov.lost != null) sc.lost = ov.lost;
    if (ov.ttr != null) sc.ttr = ov.ttr;
    if (ov.b != null) bk.share = ov.b;
    if (ov.sw != null) bk.sw = ov.sw;
    if (ov.extraDays) {
      const r = analyse(m, which).results.find(x => x.id === id);
      const fb = r && r.firstBuf;
      if (fb && fb.node) {
        const n = m.nodes.find(z => z.id === fb.node);
        if (fb.free) n.stockMax = (n.stockMax || 0) + ov.extraDays;
        else { n.stockAvg = (n.stockAvg || 0) + ov.extraDays; n.stockLow = (n.stockLow || 0) + ov.extraDays; n.stockMax = Math.max(n.stockMax || 0, n.stockAvg); }
      }
    }
  }

  const api = { ARCH, validate, suggestConstraint, analyse, simulate, mitigate, bottleneckShift, LEVERS, BIG };
  if (typeof module !== "undefined") module.exports = api; else root.Engine = api;
})(typeof window !== "undefined" ? window : this);

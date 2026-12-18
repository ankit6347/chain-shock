(function (root) {
  const N = (id, name, arch, stage, cap, normal, avg, low, max, extra) => Object.assign({ id, name, arch, stage, cap, normal, stockAvg: avg, stockLow: low, stockMax: max }, extra || {});
  const S = (tw, tl, tt, sw_, sl, st, src, bs, bsw) => ({ typ: { what: tw, lost: tl, ttr: tt }, sev: { what: sw_, lost: sl, ttr: st }, backup: { src, share: bs, sw: bsw } });
  const L = (from, to, dep, split) => ({ from, to, dep: dep == null ? 1 : dep, split });

  const refinery = {
    settings: { name: "Refinery R", industry: "Refinery", unit: "tonnes of crude processed", outputPerDay: 33000, valuePerUnit: 4300,
      valueNote: "Gross refining margin per tonne of crude (assumed, about 7 dollars a barrel)", constraint: "U1", currency: "Rs" },
    note: "Refinery R is a made up coastal refinery of about 12 million tonnes a year, modelled on Indian refineries. All figures are test data. The strategic petroleum reserve is treated as part of the backup for a Hormuz closure.",
    nodes: [
      N("C1", "Middle East crude (afloat)", "SRC", "Sources", 16000, 14850, 12, 8, 20),
      N("C2", "Russian crude (afloat)", "SRC", "Sources", 13000, 11550, 20, 14, 30),
      N("C3", "Other crude, Americas and Africa (afloat)", "SRC", "Sources", 8000, 6600, 25, 18, 35),
      N("P1", "Strait of Hormuz", "PASS", "Sea routes", 1, 1, 0, 0, 0),
      N("P2", "Red Sea and Suez route", "PASS", "Sea routes", 1, 1, 0, 0, 0),
      N("R1", "Single point mooring and jetty", "BUF", "Port", 45000, 33000, 0, 0, 0),
      N("R2", "Port crude tank farm", "BUF", "Port", 45000, 33000, 7, 4.5, 12),
      N("R3", "Refinery crude tanks", "BUF", "Refinery", 45000, 33000, 6, 4, 10),
      N("U1", "Crude distillation unit", "DIV", "Refinery", 34000, 33300, 0, 0, 0),
      N("U2", "Vacuum unit (gas oil tanks)", "DIV", "Refinery", 16000, 14850, 3, 2, 6),
      N("U3", "Fluid catalytic cracker", "CONV", "Refinery", 8000, 7400, 0, 0, 0),
      N("U4", "Hydrocracker", "CONV", "Refinery", 8000, 7350, 0, 0, 0),
      N("U5", "Hydrotreaters", "CONV", "Refinery", 22000, 19800, 0, 0, 0),
      N("U6", "Hydrogen unit", "SUP", "Refinery", 1100, 990, 0, 0, 0),
      N("U7", "Power and steam", "SUP", "Refinery", 1000, 850, 0, 0, 0),
      N("G1", "Natural gas and RLNG supply", "SRC", "Sources", 1000, 900, 0, 0, 0),
      N("K1", "Catalysts and chemicals (stock at plant)", "SUP", "Suppliers", 10, 8.5, 60, 40, 90),
      N("B1", "Blending and product tanks", "BUF", "Refinery", 40000, 31000, 8, 5, 14),
      N("D1", "Dispatch terminal", "BUF", "Dispatch", 40000, 31000, 0, 0, 0, { passage: "D2" }),
      N("D2", "Product pipeline to depots", "PASS", "Dispatch", 1, 1, 0, 0, 0),
      N("S1", "Ethanol suppliers", "SRC", "Sources", 3000, 2500, 0, 0, 0),
      N("D3", "Depots and terminals", "DIST", "Distribution", 40000, 31000, 10, 7, 15),
      N("K", "Fuel customers", "SINK", "Distribution", 32000, 31000, 0, 0, 0)
    ],
    links: [
      L("C1", "R1", 0.45), L("C2", "R1", 0.35), L("C3", "R1", 0.2), L("R1", "R2"), L("R2", "R3"), L("R3", "U1"),
      L("U1", "U2", 1, 0.45), L("U1", "U5", 0.6, 0.55), L("U2", "U3", 1, 0.5), L("U2", "U4", 1, 0.5),
      L("U6", "U5", 1, 0.5), L("U6", "U4", 1, 0.5), L("G1", "U6"), L("K1", "U3", 1, 0.5), L("K1", "U5", 1, 0.5),
      L("U5", "B1", 0.45), L("U3", "B1", 0.25), L("U4", "B1", 0.3), L("B1", "D1"), L("D1", "D3"), L("S1", "D3", 0.08), L("D3", "K")
    ].concat(["U1", "U2", "U3", "U4", "U5", "U6"].map(t => L("U7", t, 1, 1 / 6))),
    scen: {
      C1: S("Loading delay at Gulf terminal", 0.3, 15, "Supplier cuts term volumes", 0.6, 60, "Spot cargoes of other grades", 0.7, 20),
      C2: S("Shipping and payment delays under sanctions", 0.4, 30, "Sanctions stop this supply", 1, 120, "Other grades from the spot market", 0.8, 30),
      C3: S("Cargo delay", 0.5, 20, "Supplier outage", 1, 60, "Spot cargoes", 0.9, 25),
      P1: S("Attacks on tankers, fewer sailings", 0.3, 20, "Strait closed", 1, 45, "Strategic reserve release and rerouted cargoes", 0.3, 7),
      P2: S("Rerouting round Africa adds voyage days", 0.3, 60, "Route closed for most tankers", 0.6, 90, "Cape of Good Hope route", 0.7, 14),
      R1: S("Mooring hose failure", 0.6, 5, "Cyclone damage to mooring", 1, 20, "Jetty unloading of smaller tankers", 0.4, 3),
      R2: S("Tank out for inspection", 0.2, 30, "Tank fire", 0.5, 90, "Other tanks", 0.3, 1),
      R3: S("Crude transfer pump failure", 0.5, 3, "Tank roof failure", 0.4, 30, "Bypass lines", 0.3, 1),
      U1: S("Heater tube leak", 0.5, 5, "Column fire", 1, 45, "None. This is the plant constraint", 0, 0),
      U2: S("Vacuum ejector failure", 0.5, 4, "Furnace failure", 1, 25, "Sell residue as fuel oil", 0.4, 2),
      U3: S("Catalyst circulation upset", 1, 5, "Regenerator damage", 1, 40, "Export the gas oil", 0.3, 7),
      U4: S("Recycle gas compressor trip", 1, 7, "Reactor damage", 1, 60, "Route feed to the cracker", 0.3, 2),
      U5: S("Catalyst bed plugging", 0.5, 10, "High pressure separator failure", 1, 30, "Sell off spec product for export", 0.2, 5),
      U6: S("Reformer tube failure", 0.5, 7, "Purification unit failure", 1, 20, "Merchant hydrogen", 0.2, 10),
      U7: S("Boiler trip", 0.3, 2, "Captive power and steam failure", 0.8, 4, "Grid power", 0.5, 0),
      G1: S("RLNG cargo delay", 0.4, 10, "LNG terminal outage", 0.8, 30, "Naphtha as hydrogen feed", 0.6, 3),
      K1: S("Catalyst shipment delay", 1, 30, "Supplier plant shut abroad", 1, 120, "Second approved supplier", 0.7, 45),
      B1: S("Blending system failure", 0.4, 3, "Product tank fire", 0.5, 60, "Manual blending", 0.5, 1),
      D1: S("Loading gantry failure", 0.4, 5, "Terminal fire", 0.8, 30, "Rail and coastal tankers", 0.4, 3),
      D2: S("Pipeline leak", 0.6, 7, "Pipeline damage from theft or sabotage", 1, 20, "Road and rail tankers", 0.4, 3),
      S1: S("Sugar season shortfall", 0.4, 60, "Feedstock policy change", 0.6, 120, "Lower blend allowed for a period", 0.5, 15),
      D3: S("Depot strike", 0.3, 5, "Depot fire", 0.5, 30, "Neighbouring depots", 0.6, 2),
      K: S("Demand dip", 0.1, 30, "Price shock cuts demand", 0.2, 60, "Product exports", 0.6, 10)
    }
  };
  // shared passages for crude
  refinery.nodes.find(n => n.id === "C1").passage = "P1";
  refinery.nodes.find(n => n.id === "C2").passage = "P2";

  const pharma = {
    settings: { name: "Company P", industry: "Pharmaceuticals", unit: "packs of tablets", outputPerDay: 200000, valuePerUnit: 12,
      valueNote: "Contribution per pack (assumed)", constraint: "F2", currency: "Rs" },
    note: "Company P is a made up Indian generic tablet maker. All figures are test data. Switching an API source is slow because a new source needs regulatory approval.",
    nodes: [
      N("A1", "Key starting material supplier, China", "SRC", "Sources", 1, 0.85, 0, 0, 0, { passage: "P1" }),
      N("A2", "Indian API maker", "CONV", "Sources", 1, 0.88, 0, 0, 0),
      N("A3", "Imported API, China (in transit)", "SRC", "Sources", 1, 0.9, 20, 14, 30, { passage: "P1" }),
      N("P1", "Sea and air freight from China", "PASS", "Logistics", 1, 1, 0, 0, 0),
      N("W1", "API store", "BUF", "Plant stores", 1, 0.8, 60, 40, 90),
      N("E1", "Excipient suppliers", "SRC", "Sources", 1, 0.8, 0, 0, 0),
      N("W2", "Excipient store", "BUF", "Plant stores", 1, 0.8, 45, 30, 60),
      N("M1", "Packaging material suppliers", "SRC", "Sources", 1, 0.8, 0, 0, 0),
      N("W3", "Packaging material store", "BUF", "Plant stores", 1, 0.8, 30, 20, 45),
      N("F1", "Granulation and blending (granule stock)", "CONV", "Plant", 260000, 215000, 2, 1, 4),
      N("F2", "Compression and coating (bulk tablet stock)", "CONV", "Plant", 220000, 205000, 3, 2, 6),
      N("F3", "Packaging lines", "CONV", "Plant", 260000, 205000, 0, 0, 0),
      N("Q1", "Quality testing and release", "CONV", "Plant", 280000, 205000, 0, 0, 0),
      N("U1", "Purified water system (storage)", "SUP", "Utilities", 1, 0.8, 1, 0.7, 2),
      N("U2", "Power and air handling", "SUP", "Utilities", 1, 0.85, 0, 0, 0),
      N("G1", "Finished goods warehouse", "BUF", "Distribution", 300000, 200000, 30, 20, 45),
      N("C1", "Carrying and forwarding agents", "DIST", "Distribution", 300000, 200000, 15, 10, 25),
      N("C2", "Distributors and stockists", "DIST", "Distribution", 300000, 200000, 20, 14, 30),
      N("K", "Pharmacies and hospitals", "SINK", "Distribution", 210000, 200000, 0, 0, 0)
    ],
    links: [
      L("A1", "A2"), L("A2", "W1", 0.4), L("A3", "W1", 0.6), L("E1", "W2"), L("M1", "W3"),
      L("W1", "F1"), L("W2", "F1"), L("U1", "F1"), L("F1", "F2"), L("F2", "F3"), L("W3", "F3"),
      L("F3", "Q1"), L("Q1", "G1"), L("G1", "C1"), L("C1", "C2"), L("C2", "K")
    ].concat(["F1", "F2", "F3", "Q1"].map(t => L("U2", t, 1, 0.25))),
    scen: {
      A1: S("Plant shut for pollution checks", 0.5, 30, "Export restriction on the starting material", 1, 180, "Indian maker of the material, needs qualification", 0.5, 120),
      A2: S("Reactor breakdown", 0.5, 20, "Regulator warning letter at the API site", 1, 180, "Another approved API source", 0.6, 150),
      A3: S("Shipping delay at Chinese port", 0.5, 20, "Export ban on the API", 1, 120, "Approved Indian API source, after regulatory filing", 0.5, 150),
      P1: S("Container shortage", 0.4, 30, "Lockdown at Chinese ports", 0.8, 60, "Air freight", 0.3, 5),
      W1: S("Temperature excursion puts stock on hold", 0.3, 10, "Store fire", 0.8, 60, "Rented approved store", 0.5, 7),
      E1: S("Supplier delay", 0.5, 20, "Supplier quality failure", 1, 60, "Second approved supplier", 0.8, 30),
      W2: S("Stock on hold", 0.2, 5, "Store damage", 0.6, 30, "Rented store", 0.5, 3),
      M1: S("Foil and carton delay", 0.5, 10, "Printer quality failure", 1, 30, "Second vendor", 0.8, 10),
      W3: S("Stock on hold", 0.2, 5, "Store damage", 0.6, 30, "Rented store", 0.5, 3),
      F1: S("Fluid bed dryer breakdown", 0.5, 5, "Contamination finding closes the area", 1, 45, "Contract manufacturer, needs approval", 0.3, 60),
      F2: S("Press tooling failure", 0.3, 4, "Regulator observation stops a line", 0.6, 60, "None. This is the plant constraint", 0, 0),
      F3: S("Blister machine breakdown", 0.4, 4, "Serialisation system failure", 1, 10, "Manual packing", 0.2, 2),
      Q1: S("Lab instrument breakdown", 0.5, 5, "Data integrity finding at the lab", 0.7, 60, "Outside approved lab", 0.5, 20),
      U1: S("Membrane failure", 0.5, 3, "Microbial contamination of the water system", 1, 21, "Bought purified water", 0.3, 2),
      U2: S("Air handling unit failure", 0.3, 2, "Transformer failure", 0.8, 7, "Diesel generator sets", 0.7, 0),
      G1: S("Warehouse system outage", 0.3, 3, "Warehouse flooding", 0.7, 30, "Third party warehouse", 0.5, 5),
      C1: S("Agent dispute", 0.3, 15, "Tax or permit problem", 0.6, 30, "Direct dispatch", 0.5, 7),
      C2: S("Trade strike", 0.3, 7, "Distributor insolvency", 0.5, 45, "Other stockists", 0.7, 10),
      K: S("Seasonal dip", 0.1, 30, "Price control cuts sales", 0.2, 90, "Exports", 0.3, 30)
    }
  };

  // Telecom validation: data from the INSEAD case and Golany thesis (fuse MBR034 and grounding unit GHY456)
  const wk = 7;
  const telecom = {
    settings: { name: "TelCo (INSEAD case)", industry: "Telecom validation", unit: "customer days of service", outputPerDay: 22084936, valuePerUnit: 200 / 7,
      valueNote: "ARPU of 200 dollars a week, per the case", constraint: "CAS", currency: "$" },
    note: "Reproduces the published case. Cover for MBR034 is 465 units over 83 units a week, and for GHY456 477 units over 53 units a week, both converted to days.",
    nodes: [
      N("T3C", "Fuse tier 3 supplier 3C", "SRC", "Suppliers", 1, 1, 0, 0, 0),
      N("TF", "Fuse tier 1 and 2 suppliers", "CONV", "Suppliers", 1, 0.9, 0, 0, 0),
      N("FUSE", "Fuse unit MBR034 stock", "BUF", "Inventory", 1, 1, 465 / 83 * wk, 465 / 83 * wk, 120),
      N("TG", "Grounding unit vendor", "SRC", "Suppliers", 1, 1, 0, 0, 0),
      N("GHY", "Grounding unit GHY456 stock", "BUF", "Inventory", 1, 1, 477 / 53 * wk, 477 / 53 * wk, 120),
      N("CAS", "Customer access switches", "CONV", "Network", 1, 1, 0, 0, 0),
      N("CUST", "Customers", "SINK", "Network", 1, 1, 0, 0, 0)
    ],
    links: [L("T3C", "TF"), L("TF", "FUSE"), L("FUSE", "CAS"), L("TG", "GHY"), L("GHY", "CAS"), L("CAS", "CUST")],
    scen: {
      T3C: S("Major disruption at 3C, per the case", 1, 84, "Major disruption at 3C, per the case", 1, 84, "Alternative 3C supplier, 9 weeks", 1, 63),
      TF: S("Tier 1 supplier delay", 0.5, 14, "Tier 1 supplier fire", 1, 60, "None", 0, 0),
      FUSE: S("Stock on hold", 0.2, 5, "Store damage", 0.6, 20, "None", 0, 0),
      TG: S("Vendor stops supply", 1, 70, "Vendor stops supply", 1, 120, "None", 0, 0),
      GHY: S("Stock on hold", 0.2, 5, "Store damage", 0.6, 20, "None", 0, 0),
      CAS: S("Switch outage", 0.1, 2, "Regional outage", 0.3, 7, "Cells on wheels", 0.5, 1),
      CUST: S("None", 0, 0, "None", 0, 0, "None", 0, 0)
    }
  };

  const out = { refinery, pharma, telecom };
  if (typeof module !== "undefined") module.exports = out; else { root.PRESETS = root.PRESETS || {}; Object.assign(root.PRESETS, out); }
})(typeof window !== "undefined" ? window : this);

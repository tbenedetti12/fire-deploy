import React, { useState, useMemo, useCallback } from "react";
import {
  ResponsiveContainer, LineChart, Line, AreaChart, Area, BarChart, Bar,
  PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ReferenceLine,
} from "recharts";
import {
  Wallet, Home, TrendingUp, PiggyBank, Calculator, FileText, Settings2,
  ChevronDown, ChevronRight, Plus, Trash2, Info, Menu, X, Anchor,
  Compass, Sailboat,
} from "lucide-react";

/* ============================================================================
   DESIGN TOKENS
   Palette  : ink #11221C (chrome) / paper #F6F2E9 (ledger cards) /
              gold #B68D40 (signature / destination) / forest #1F4D3D (growth) /
              rust #A8472B (cost / warning) / ash #8A8275 (muted)
   Type     : Fraunces (display numerals) · Inter (UI) · IBM Plex Mono (data)
   Signature: the "chronometer" FIRE gauge — a brass-style radial dial

   NOTE: this artifact renderer only ships Tailwind's pre-defined base
   classes (no JIT compiler), so every custom color, font and pixel size
   below is applied via inline `style`, not bracket-arbitrary classes.
============================================================================ */

const C = {
  ink: "#11221C",
  ink2: "#1A2E26",
  paper: "#F6F2E9",
  paperDim: "#ECE6D6",
  gold: "#B68D40",
  goldLight: "#D8B97A",
  forest: "#1F4D3D",
  forestLight: "#3D7763",
  rust: "#A8472B",
  ash: "#8A8275",
  inkText: "#2A2620",
};
const FONT_DISPLAY = "'Fraunces', serif";
const FONT_UI = "'Inter', sans-serif";
const FONT_MONO = "'IBM Plex Mono', monospace";

const hairline = (op = 0.1, color = "42,38,32") => ({ borderColor: `rgba(${color},${op})` });

const FONT_IMPORT = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
`;

const EUR = (v, opts = {}) => {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const d = opts.decimals ?? 0;
  return v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }) + " €";
};
const PCT = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? "—" : (v * 100).toFixed(d) + " %");
const fmtAge = (a) => (a === null ? "—" : typeof a === "number" ? a.toFixed(1) + " ans" : a);

/* ============================================================================
   DEFAULT GENERIC PROFILE (anonymised example — fully editable)
============================================================================ */

const DEFAULT_STATE = {
  profil: { ageActuel: 35, ageHorizonCoast: 64 },
  envelopes: [
    { id: "pea", label: "PEA", montant: 60000, cat: "marche" },
    { id: "cto_a", label: "CTO — actions", montant: 40000, cat: "marche" },
    { id: "cto_c", label: "CTO — cash", montant: 20000, cat: "cash" },
    { id: "livrets", label: "Livrets (LA, LDDS…)", montant: 30000, cat: "cash" },
    { id: "av", label: "Assurance-vie", montant: 20000, cat: "marche" },
    { id: "per", label: "PER / épargne retraite existante", montant: 5000, cat: "retraite" },
    { id: "cc", label: "Comptes courants", montant: 8000, cat: "cash" },
    { id: "rp", label: "Apport résidence principale", montant: 100000, cat: "illiquide" },
  ],
  revenus: {
    salaireBrutAnnuel: 60000,
    cotisationsPct: 0.22,
    abattementPct: 0.10,
    epargneMensuelle: 1200,
    tmi: 0.30,
  },
  rp: {
    valeurMarche: 350000,
    crd: 220000,
    fraisVentePct: 0.05,
    quotePart: 1.0,
    mensualiteActuelle: 900,
    loyerEquivalent: 850,
    quotePartLoyer: 1.0,
  },
  marche: {
    rendementCash: 0.025,
    rendementMarche: 0.07,
    prudent: 0.05,
    equilibre: 0.07,
    dynamique: 0.09,
  },
  fire: {
    swr: 0.04,
    depenseAnnuelleCible: 36000,
  },
  per: { pass: 47100 },
  rachat: { horizonAnnees: 7, apportRachat: 110000 },
  semiFire: { revenuMensuel: 1200 },
  scenarioActif: { rp: "conservee", per: "non", semiFire: false, rendementKey: "equilibre" },
};

/* ============================================================================
   COMPUTATION ENGINE — pure functions, generic for any profile
============================================================================ */

function capitalFinancier(envelopes) {
  return envelopes.filter((e) => e.cat !== "illiquide").reduce((s, e) => s + (Number(e.montant) || 0), 0);
}
function capitalParCategorie(envelopes, cat) {
  return envelopes.filter((e) => e.cat === cat).reduce((s, e) => s + (Number(e.montant) || 0), 0);
}
function rendementMixte(envelopes, rCash, rMarche) {
  const cash = capitalParCategorie(envelopes, "cash");
  const marche = capitalParCategorie(envelopes, "marche") + capitalParCategorie(envelopes, "retraite");
  const total = cash + marche;
  if (total <= 0) return rMarche;
  return (cash * rCash + marche * rMarche) / total;
}
function perPlafond(revenus, pass) {
  const net = revenus.salaireBrutAnnuel * (1 - revenus.cotisationsPct) * (1 - revenus.abattementPct);
  const plancher = 0.10 * pass;
  const calc = 0.10 * net;
  return Math.max(calc, plancher);
}
function netVenteRP(rp) {
  const produit = rp.valeurMarche - rp.crd - rp.valeurMarche * rp.fraisVentePct;
  return Math.max(0, produit) * rp.quotePart;
}
function deltaMensuelLocationVsCredit(rp) {
  return rp.mensualiteActuelle - rp.loyerEquivalent * rp.quotePartLoyer;
}

function simulateScenario(state, opts) {
  const { profil, envelopes, revenus, rp, marche, fire, per, rachat, semiFire } = state;
  const r = marche[opts.rendementKey] ?? marche.equilibre;
  const rPer = marche.equilibre;
  const baseFin = capitalFinancier(envelopes);
  const perExistant = capitalParCategorie(envelopes, "retraite");
  const plafond = perPlafond(revenus, per.pass);

  let capDisp0 = baseFin - perExistant;
  let capPer0 = perExistant;

  const isVendue = opts.rp === "vendue" || opts.rp === "rachat";
  if (isVendue) capDisp0 += netVenteRP(rp);

  let perAnnuel = 0;
  if (opts.per === "plafond" || opts.per === "rattrapage") perAnnuel = plafond;
  if (opts.per === "rattrapage") {
    const lump = Math.max(0, plafond * 3);
    capPer0 += lump;
    capDisp0 += lump * revenus.tmi;
  }

  const epargneBase = revenus.epargneMensuelle * 12;
  const delta = deltaMensuelLocationVsCredit(rp) * 12;

  const cibleDepense = fire.depenseAnnuelleCible - (opts.semiFire ? semiFire.revenuMensuel * 12 : 0);
  const cible = Math.max(0, cibleDepense) / fire.swr;

  const horizon = 60;
  let capDisp = capDisp0, capPer = capPer0;
  const series = [{ t: 0, age: profil.ageActuel, capDisp, capPer, total: capDisp + capPer }];
  let ageFire = null, ageCoast = null;
  if (capDisp0 * Math.pow(1 + r, Math.max(0, profil.ageHorizonCoast - profil.ageActuel)) >= cible) {
    ageCoast = profil.ageActuel;
  }

  for (let t = 1; t <= horizon; t++) {
    let epargneAnn = epargneBase;
    if (isVendue && !(opts.rp === "rachat" && t > rachat.horizonAnnees)) epargneAnn += delta;
    if (perAnnuel > 0) epargneAnn -= perAnnuel * (1 - revenus.tmi);

    capDisp = capDisp * (1 + r) + epargneAnn;
    if (opts.rp === "rachat" && t === rachat.horizonAnnees) capDisp -= rachat.apportRachat;
    capPer = capPer * (1 + rPer) + perAnnuel;

    const age = profil.ageActuel + t;
    series.push({ t, age, capDisp: Math.round(capDisp), capPer: Math.round(capPer), total: Math.round(capDisp + capPer) });

    if (ageFire === null && capDisp >= cible) ageFire = age;
    if (ageCoast === null) {
      const yearsToHorizon = Math.max(0, profil.ageHorizonCoast - age);
      if (capDisp * Math.pow(1 + r, yearsToHorizon) >= cible) ageCoast = age;
    }
  }

  return { series, ageFire, ageCoast, cible, capDisp0, capPer0, capitalDispFinal: capDisp, capitalPerFinal: capPer, plafondPER: plafond };
}

/* ============================================================================
   SMALL UI PRIMITIVES (inline-styled)
============================================================================ */

const eyebrow = { fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: C.ash };

function Field({ label, value, onChange, suffix, type = "number", step, hint }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
        <span style={eyebrow}>{label}</span>
        {hint && <span style={{ fontSize: 10, color: C.ash, fontStyle: "italic", opacity: 0.8 }}>{hint}</span>}
      </div>
      <div style={{ display: "flex", alignItems: "center", background: C.paper, border: "1px solid", ...hairline(0.18, "42,38,32"), borderRadius: 3, overflow: "hidden" }}>
        <input
          type={type}
          step={step ?? "any"}
          value={value}
          onChange={(e) => onChange(type === "number" ? parseFloat(e.target.value || 0) : e.target.value)}
          style={{ width: "100%", background: "transparent", padding: "7px 10px", fontSize: 13, outline: "none", border: "none", fontFamily: FONT_MONO, color: C.inkText }}
        />
        {suffix && <span style={{ padding: "0 8px", fontSize: 11, color: C.ash, borderLeft: "1px solid rgba(42,38,32,0.12)" }}>{suffix}</span>}
      </div>
    </label>
  );
}

function Select({ label, value, onChange, options, hint }) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
        <span style={eyebrow}>{label}</span>
        {hint && <span style={{ fontSize: 10, color: C.ash, fontStyle: "italic", opacity: 0.8 }}>{hint}</span>}
      </div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: "100%", background: C.paper, border: "1px solid rgba(42,38,32,0.18)", borderRadius: 3, padding: "7px 10px", fontSize: 13, outline: "none", color: C.inkText, fontFamily: FONT_UI }}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "6px 0", cursor: "pointer", userSelect: "none" }} onClick={() => onChange(!checked)}>
      <span style={{ fontSize: 12, color: C.goldLight }}>{label}</span>
      <span style={{ width: 36, height: 20, borderRadius: 999, position: "relative", background: checked ? C.gold : "rgba(246,242,233,0.18)", transition: "background 0.2s" }}>
        <span style={{ position: "absolute", top: 2, left: checked ? 18 : 2, width: 16, height: 16, borderRadius: "50%", background: C.paper, transition: "left 0.2s" }} />
      </span>
    </div>
  );
}

function Collapsible({ title, icon: Icon, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ borderBottom: "1px solid rgba(246,242,233,0.1)" }}>
      <button onClick={() => setOpen(!open)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "12px 4px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}>
        {Icon && <Icon size={14} color={C.gold} />}
        <span style={{ flex: 1, fontSize: 12, fontWeight: 500, letterSpacing: "0.06em", color: C.paper, textTransform: "uppercase", fontFamily: FONT_UI }}>{title}</span>
        {open ? <ChevronDown size={14} color={C.ash} /> : <ChevronRight size={14} color={C.ash} />}
      </button>
      {open && <div style={{ paddingBottom: 12, paddingLeft: 4, paddingRight: 4 }}>{children}</div>}
    </div>
  );
}

function Card({ children, style }) {
  return (
    <div style={{ background: C.paper, borderRadius: 3, border: "1px solid rgba(42,38,32,0.1)", boxShadow: "0 1px 0 rgba(0,0,0,0.04)", ...style }}>
      {children}
    </div>
  );
}

function KPI({ label, value, sub, accent = "ink" }) {
  const accentColor = accent === "gold" ? C.gold : accent === "forest" ? C.forest : accent === "rust" ? C.rust : C.inkText;
  return (
    <Card style={{ padding: "14px 16px", flex: 1, minWidth: 160 }}>
      <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em", color: C.ash, marginBottom: 4 }}>{label}</div>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, lineHeight: 1, color: accentColor }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: C.ash, marginTop: 4 }}>{sub}</div>}
    </Card>
  );
}

function FireGauge({ ageActuel, ageFire, ageHorizon = 70 }) {
  const span = Math.max(1, ageHorizon - ageActuel);
  const progress = ageFire ? Math.min(1, Math.max(0, (ageFire - ageActuel) / span)) : 0;
  const R = 80, CX = 100, CY = 100, STROKE = 10;
  const startAngle = -210, endAngle = 30;
  const toXY = (angleDeg, radius) => {
    const a = (angleDeg * Math.PI) / 180;
    return [CX + radius * Math.cos(a), CY + radius * Math.sin(a)];
  };
  const describeArc = (a0, a1, radius) => {
    const [x0, y0] = toXY(a0, radius);
    const [x1, y1] = toXY(a1, radius);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M ${x0} ${y0} A ${radius} ${radius} 0 ${large} 1 ${x1} ${y1}`;
  };
  const angleNow = startAngle + (endAngle - startAngle) * progress;
  const ticks = [];
  for (let age = Math.ceil(ageActuel / 5) * 5; age <= ageHorizon; age += 5) {
    const p = (age - ageActuel) / span;
    const ang = startAngle + (endAngle - startAngle) * p;
    const [tx, ty] = toXY(ang, R - 18);
    ticks.push(<text key={age} x={tx} y={ty} fontSize="8" fill={C.ash} textAnchor="middle" fontFamily={FONT_MONO}>{age}</text>);
  }
  return (
    <svg viewBox="0 0 200 180" style={{ width: "100%", maxWidth: 280, margin: "0 auto", display: "block" }}>
      <path d={describeArc(startAngle, endAngle, R)} fill="none" stroke="#2A2620" strokeOpacity="0.12" strokeWidth={STROKE} strokeLinecap="round" />
      {ageFire && <path d={describeArc(startAngle, angleNow, R)} fill="none" stroke={C.gold} strokeWidth={STROKE} strokeLinecap="round" />}
      {ticks}
      <circle cx={CX} cy={CY} r={3} fill={C.gold} />
      <text x={CX} y={CY - 6} textAnchor="middle" fontFamily={FONT_DISPLAY} fontSize="34" fill={C.inkText}>
        {ageFire ? ageFire.toFixed(1) : "—"}
      </text>
      <text x={CX} y={CY + 16} textAnchor="middle" fontFamily={FONT_UI} fontSize="9" letterSpacing="1" fill={C.ash}>
        ÂGE FIRE ESTIMÉ
      </text>
    </svg>
  );
}

/* ============================================================================
   MAIN APPLICATION
============================================================================ */

export default function FireEngine() {
  const [state, setState] = useState(DEFAULT_STATE);
  const [tab, setTab] = useState("synthese");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const set = useCallback((path, value) => {
    setState((prev) => {
      const next = JSON.parse(JSON.stringify(prev));
      let obj = next;
      for (let i = 0; i < path.length - 1; i++) obj = obj[path[i]];
      obj[path[path.length - 1]] = value;
      return next;
    });
  }, []);

  const updateEnvelope = (id, field, value) => {
    setState((prev) => ({ ...prev, envelopes: prev.envelopes.map((e) => (e.id === id ? { ...e, [field]: value } : e)) }));
  };
  const addEnvelope = () => {
    setState((prev) => ({ ...prev, envelopes: [...prev.envelopes, { id: "e" + Date.now(), label: "Nouvelle enveloppe", montant: 0, cat: "marche" }] }));
  };
  const removeEnvelope = (id) => {
    setState((prev) => ({ ...prev, envelopes: prev.envelopes.filter((e) => e.id !== id) }));
  };

  const baseFin = useMemo(() => capitalFinancier(state.envelopes), [state.envelopes]);
  const blend = useMemo(() => rendementMixte(state.envelopes, state.marche.rendementCash, state.marche.rendementMarche), [state.envelopes, state.marche]);
  const revenuNetAnnuel = state.revenus.salaireBrutAnnuel * (1 - state.revenus.cotisationsPct);
  const epargneAnnuelle = state.revenus.epargneMensuelle * 12;
  const tauxEpargne = revenuNetAnnuel > 0 ? epargneAnnuelle / revenuNetAnnuel : 0;
  const fireNumber = state.fire.depenseAnnuelleCible / state.fire.swr;
  const plafondPER = useMemo(() => perPlafond(state.revenus, state.per.pass), [state.revenus, state.per.pass]);

  const activeScenario = useMemo(() => simulateScenario(state, state.scenarioActif), [state]);

  const comparatif = useMemo(() => {
    const rk = state.scenarioActif.rendementKey;
    const A = simulateScenario(state, { rp: "conservee", per: "non", semiFire: false, rendementKey: rk });
    const B = simulateScenario(state, { rp: "vendue", per: "non", semiFire: false, rendementKey: rk });
    const C2 = simulateScenario(state, { rp: "rachat", per: "non", semiFire: false, rendementKey: rk });
    const D = simulateScenario(state, { rp: "conservee", per: "plafond", semiFire: false, rendementKey: rk });
    const E = simulateScenario(state, { rp: "conservee", per: "non", semiFire: true, rendementKey: rk });
    return [
      { key: "A", nom: "RP conservée (référence)", age: A.ageFire, type: "fire" },
      { key: "B", nom: "RP vendue + capital investi", age: B.ageFire, type: "fire" },
      { key: "C", nom: "Achat RP futur (vente puis rachat)", age: C2.ageFire, type: "fire" },
      { key: "D", nom: `PER utilisé (plafond ${EUR(plafondPER)}/an)`, age: D.ageFire, type: "fire" },
      { key: "E", nom: "Semi-FIRE (revenu complémentaire)", age: E.ageFire, type: "fire" },
      { key: "F", nom: "Coast FIRE (capital « suffisant »)", age: A.ageCoast, type: "coast" },
    ];
  }, [state, plafondPER]);

  const allocationData = state.envelopes.filter((e) => e.cat !== "illiquide").map((e) => ({ name: e.label, value: e.montant, cat: e.cat }));
  const CAT_COLOR = { marche: C.forest, cash: C.ash, retraite: C.gold };
  const pieColors = allocationData.map((e) => CAT_COLOR[e.cat] || C.forest);

  const planAnnuel = useMemo(() => {
    const enveloppeActuellePEA = state.envelopes.find((e) => e.id === "pea")?.montant || 0;
    const capaciteRestantePEA = Math.max(0, 150000 - enveloppeActuellePEA);
    let reste = epargneAnnuelle;
    const lignes = [];
    const perM = Math.min(reste, plafondPER); reste -= perM;
    lignes.push({ nom: "PER (déduction fiscale)", montant: perM, note: state.revenus.tmi >= 0.30 ? "priorité haute — TMI élevée" : "à arbitrer — TMI modérée" });
    const peaM = Math.min(reste, capaciteRestantePEA); reste -= peaM;
    lignes.push({ nom: "PEA (ETF monde / S&P 500)", montant: peaM, note: capaciteRestantePEA <= 0 ? "plafond atteint" : "enveloppe la plus efficiente après le PER" });
    const avM = Math.min(reste, reste * 0.6); reste -= avM;
    lignes.push({ nom: "Assurance-vie (UC)", montant: avM, note: "transmission + abattement après 8 ans" });
    lignes.push({ nom: "CTO (reliquat)", montant: Math.max(0, reste), note: "flexibilité, sans avantage fiscal" });
    return lignes;
  }, [state, epargneAnnuelle, plafondPER]);

  const TABS = [
    { id: "synthese", label: "Synthèse", icon: Compass },
    { id: "scenarios", label: "Scénarios", icon: Sailboat },
    { id: "fiscalite", label: "Fiscalité", icon: Calculator },
    { id: "plan", label: "Plan annuel", icon: PiggyBank },
    { id: "rapport", label: "Rapport", icon: FileText },
  ];

  return (
    <div style={{ fontFamily: FONT_UI, minHeight: "100vh", background: C.ink, color: C.paper }} className="flex flex-col lg:flex-row">
      <style>{FONT_IMPORT}{`
        ::selection { background: ${C.gold}55; }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
        input::-webkit-outer-spin-button, input::-webkit-inner-spin-button { -webkit-appearance: none; margin:0; }
        .fe-sidebar { position: fixed; top:0; bottom:0; left:0; z-index:40; width:320px; overflow-y:auto;
          transform: translateX(-100%); transition: transform 0.3s; }
        .fe-sidebar.fe-open { transform: translateX(0); }
        @media (min-width: 1024px) {
          .fe-sidebar { position: static; transform: none; height: 100vh; }
        }
      `}</style>

      <div className="flex lg:hidden" style={{ alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid rgba(246,242,233,0.1)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Anchor size={16} color={C.gold} />
          <span style={{ fontSize: 13, letterSpacing: "0.15em", textTransform: "uppercase" }}>FIRE Engine</span>
        </div>
        <button onClick={() => setDrawerOpen(true)} style={{ background: "none", border: "none", color: C.paper, padding: 6 }}><Menu size={20} /></button>
      </div>

      {drawerOpen && <div className="lg:hidden" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 30 }} onClick={() => setDrawerOpen(false)} />}

      <aside
        className={`fe-sidebar${drawerOpen ? " fe-open" : ""}`}
        style={{
          background: C.ink, borderRight: "1px solid rgba(246,242,233,0.1)",
        }}
      >
        <div style={{ padding: "16px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(246,242,233,0.1)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Anchor size={18} color={C.gold} />
            <div>
              <div style={{ fontSize: 13, letterSpacing: "0.16em", textTransform: "uppercase", fontWeight: 500 }}>FIRE Engine</div>
              <div style={{ fontSize: 10, color: C.ash }}>moteur générique &amp; paramétrable</div>
            </div>
          </div>
          <button className="lg:hidden" onClick={() => setDrawerOpen(false)} style={{ background: "none", border: "none", color: C.paper, padding: 4 }}><X size={18} /></button>
        </div>

        <div style={{ padding: "0 12px" }}>
          <Collapsible title="Profil" icon={Settings2} defaultOpen>
            <Field label="Âge actuel" suffix="ans" value={state.profil.ageActuel} onChange={(v) => set(["profil", "ageActuel"], v)} />
            <Field label="Horizon Coast FIRE" suffix="ans" value={state.profil.ageHorizonCoast} onChange={(v) => set(["profil", "ageHorizonCoast"], v)} hint="retraite légale visée" />
          </Collapsible>

          <Collapsible title="Patrimoine" icon={Wallet} defaultOpen>
            {state.envelopes.map((e) => (
              <div key={e.id} style={{ marginBottom: 8, padding: 8, background: C.ink2, borderRadius: 3 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                  <input
                    value={e.label}
                    onChange={(ev) => updateEnvelope(e.id, "label", ev.target.value)}
                    style={{ flex: 1, background: "transparent", fontSize: 12, color: C.paper, outline: "none", border: "none", borderBottom: "1px solid transparent", fontFamily: FONT_UI }}
                  />
                  <button onClick={() => removeEnvelope(e.id)} style={{ background: "none", border: "none", color: C.ash, cursor: "pointer", padding: 0 }}><Trash2 size={12} /></button>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="number"
                    value={e.montant}
                    onChange={(ev) => updateEnvelope(e.id, "montant", parseFloat(ev.target.value || 0))}
                    style={{ flex: 1, background: C.paper, color: C.inkText, fontFamily: FONT_MONO, fontSize: 12, padding: "4px 8px", borderRadius: 3, border: "none", outline: "none" }}
                  />
                  <select
                    value={e.cat}
                    onChange={(ev) => updateEnvelope(e.id, "cat", ev.target.value)}
                    style={{ background: C.paper, color: C.inkText, fontSize: 11, padding: "4px 4px", borderRadius: 3, border: "none", outline: "none" }}
                  >
                    <option value="marche">marché</option>
                    <option value="cash">cash</option>
                    <option value="retraite">retraite</option>
                    <option value="illiquide">illiquide</option>
                  </select>
                </div>
              </div>
            ))}
            <button onClick={addEnvelope} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: C.goldLight, background: "none", border: "none", cursor: "pointer", marginTop: 4, padding: 0 }}>
              <Plus size={12} /> Ajouter une enveloppe
            </button>
          </Collapsible>

          <Collapsible title="Revenus & épargne" icon={TrendingUp}>
            <Field label="Salaire brut annuel" suffix="€" value={state.revenus.salaireBrutAnnuel} onChange={(v) => set(["revenus", "salaireBrutAnnuel"], v)} />
            <Field label="Cotisations sociales" suffix="%" value={state.revenus.cotisationsPct * 100} onChange={(v) => set(["revenus", "cotisationsPct"], v / 100)} />
            <Field label="Abattement frais pro." suffix="%" value={state.revenus.abattementPct * 100} onChange={(v) => set(["revenus", "abattementPct"], v / 100)} />
            <Field label="Épargne mensuelle" suffix="€" value={state.revenus.epargneMensuelle} onChange={(v) => set(["revenus", "epargneMensuelle"], v)} />
            <Field label="TMI" suffix="%" value={state.revenus.tmi * 100} onChange={(v) => set(["revenus", "tmi"], v / 100)} />
          </Collapsible>

          <Collapsible title="Résidence principale" icon={Home}>
            <Field label="Valeur de marché" suffix="€" value={state.rp.valeurMarche} onChange={(v) => set(["rp", "valeurMarche"], v)} />
            <Field label="Capital restant dû" suffix="€" value={state.rp.crd} onChange={(v) => set(["rp", "crd"], v)} />
            <Field label="Frais de vente" suffix="%" value={state.rp.fraisVentePct * 100} onChange={(v) => set(["rp", "fraisVentePct"], v / 100)} />
            <Field label="Quote-part détenue" suffix="%" value={state.rp.quotePart * 100} onChange={(v) => set(["rp", "quotePart"], v / 100)} />
            <Field label="Mensualité actuelle" suffix="€" value={state.rp.mensualiteActuelle} onChange={(v) => set(["rp", "mensualiteActuelle"], v)} />
            <Field label="Loyer équivalent" suffix="€" value={state.rp.loyerEquivalent} onChange={(v) => set(["rp", "loyerEquivalent"], v)} />
            <Field label="Horizon rachat futur" suffix="ans" value={state.rachat.horizonAnnees} onChange={(v) => set(["rachat", "horizonAnnees"], v)} />
            <Field label="Apport au rachat" suffix="€" value={state.rachat.apportRachat} onChange={(v) => set(["rachat", "apportRachat"], v)} />
          </Collapsible>

          <Collapsible title="Marché & FIRE" icon={Compass}>
            <Field label="Rendement cash" suffix="%" value={state.marche.rendementCash * 100} onChange={(v) => set(["marche", "rendementCash"], v / 100)} />
            <Field label="Rendement marché" suffix="%" value={state.marche.rendementMarche * 100} onChange={(v) => set(["marche", "rendementMarche"], v / 100)} />
            <Field label="Prudent" suffix="%" value={state.marche.prudent * 100} onChange={(v) => set(["marche", "prudent"], v / 100)} />
            <Field label="Équilibré" suffix="%" value={state.marche.equilibre * 100} onChange={(v) => set(["marche", "equilibre"], v / 100)} />
            <Field label="Dynamique" suffix="%" value={state.marche.dynamique * 100} onChange={(v) => set(["marche", "dynamique"], v / 100)} />
            <Select label="Hypothèse retenue" value={state.scenarioActif.rendementKey} onChange={(v) => set(["scenarioActif", "rendementKey"], v)}
              options={[{ value: "prudent", label: "Prudent" }, { value: "equilibre", label: "Équilibré" }, { value: "dynamique", label: "Dynamique" }]} />
            <Select label="Règle de retrait (SWR)" value={state.fire.swr} onChange={(v) => set(["fire", "swr"], parseFloat(v))}
              options={[{ value: 0.03, label: "3,0 %" }, { value: 0.035, label: "3,5 %" }, { value: 0.04, label: "4,0 %" }]} />
            <Field label="Dépense annuelle cible" suffix="€" value={state.fire.depenseAnnuelleCible} onChange={(v) => set(["fire", "depenseAnnuelleCible"], v)} />
            <Field label="PASS (référence PER)" suffix="€" value={state.per.pass} onChange={(v) => set(["per", "pass"], v)} hint="service-public.fr" />
          </Collapsible>

          <Collapsible title="Scénario actif" icon={Sailboat} defaultOpen>
            <Select label="Résidence principale" value={state.scenarioActif.rp} onChange={(v) => set(["scenarioActif", "rp"], v)}
              options={[{ value: "conservee", label: "Conservée" }, { value: "vendue", label: "Vendue + capital investi" }, { value: "rachat", label: "Vendue puis rachetée" }]} />
            <Select label="PER" value={state.scenarioActif.per} onChange={(v) => set(["scenarioActif", "per"], v)}
              options={[{ value: "non", label: "Non utilisé" }, { value: "plafond", label: "Utilisé (plafond annuel)" }, { value: "rattrapage", label: "Plafond + rattrapage" }]} />
            <Toggle label="Semi-FIRE (revenu complémentaire)" checked={state.scenarioActif.semiFire} onChange={(v) => set(["scenarioActif", "semiFire"], v)} />
            {state.scenarioActif.semiFire && (
              <Field label="Revenu complémentaire" suffix="€/mois" value={state.semiFire.revenuMensuel} onChange={(v) => set(["semiFire", "revenuMensuel"], v)} />
            )}
          </Collapsible>
        </div>
        <div style={{ padding: 16, fontSize: 10, color: C.ash, lineHeight: 1.5 }}>
          Outil de simulation indicatif, non constitutif d'un conseil en investissement. À valider avec un professionnel agréé.
        </div>
      </aside>

      <main style={{ flex: 1, background: C.paper, minHeight: "100vh" }}>
        <div className="hidden lg:flex" style={{ alignItems: "center", padding: "20px 24px 0" }}>
          <Anchor size={16} color={C.gold} style={{ marginRight: 8 }} />
          <span style={{ fontSize: 13, letterSpacing: "0.16em", textTransform: "uppercase", color: C.inkText, fontWeight: 500, marginRight: 24 }}>FIRE Engine</span>
        </div>

        <nav style={{ display: "flex", gap: 2, padding: "16px 16px 0", borderBottom: "1px solid rgba(42,38,32,0.1)", overflowX: "auto" }}>
          {TABS.map((t) => {
            const Icon = t.icon;
            const activeTab = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                style={{
                  display: "flex", alignItems: "center", gap: 6, padding: "10px 14px", fontSize: 12.5, whiteSpace: "nowrap",
                  color: activeTab ? C.inkText : C.ash, fontWeight: activeTab ? 500 : 400, background: "none", border: "none",
                  borderBottomWidth: 2, borderBottomStyle: "solid", borderBottomColor: activeTab ? C.gold : "transparent",
                  cursor: "pointer", fontFamily: FONT_UI,
                }}
              >
                <Icon size={13} /> {t.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 lg:p-6">
          {tab === "synthese" && (
            <SyntheseTab state={state} baseFin={baseFin} blend={blend} tauxEpargne={tauxEpargne}
              fireNumber={fireNumber} activeScenario={activeScenario} allocationData={allocationData} pieColors={pieColors} />
          )}
          {tab === "scenarios" && <ScenariosTab state={state} comparatif={comparatif} activeScenario={activeScenario} />}
          {tab === "fiscalite" && <FiscaliteTab state={state} plafondPER={plafondPER} />}
          {tab === "plan" && <PlanTab epargneAnnuelle={epargneAnnuelle} planAnnuel={planAnnuel} />}
          {tab === "rapport" && (
            <RapportTab state={state} baseFin={baseFin} blend={blend} tauxEpargne={tauxEpargne}
              fireNumber={fireNumber} activeScenario={activeScenario} comparatif={comparatif}
              plafondPER={plafondPER} planAnnuel={planAnnuel} />
          )}
        </div>
      </main>
    </div>
  );
}

/* ============================================================================
   TAB: SYNTHÈSE
============================================================================ */
function SyntheseTab({ state, baseFin, blend, tauxEpargne, fireNumber, activeScenario, allocationData, pieColors }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <KPI label="Capital financier actuel" value={EUR(baseFin)} sub="hors actifs illiquides" />
        <KPI label="Taux d'épargne réel" value={PCT(tauxEpargne)} sub="épargne / revenu net" accent="forest" />
        <KPI label="Rendement mixte actuel" value={PCT(blend)} sub="selon allocation cash/marché" />
        <KPI label="FIRE number" value={EUR(fireNumber)} sub={`dépense cible ÷ ${PCT(state.fire.swr, 1)} SWR`} accent="gold" />
      </div>

      <div style={{ gap: 20 }} className="grid grid-cols-1 lg:grid-cols-3">
        <Card style={{ padding: 20, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ ...eyebrow, alignSelf: "flex-start", marginBottom: 8 }}>Scénario actif</div>
          <FireGauge ageActuel={state.profil.ageActuel} ageFire={activeScenario.ageFire} ageHorizon={Math.max(state.profil.ageHorizonCoast + 6, (activeScenario.ageFire || state.profil.ageActuel) + 6)} />
          <div style={{ fontSize: 11, color: C.ash, textAlign: "center", marginTop: 8 }}>
            Coast FIRE estimé : <span style={{ fontFamily: FONT_MONO, color: C.inkText }}>{fmtAge(activeScenario.ageCoast)}</span>
          </div>
        </Card>

        <Card style={{ padding: 20 }} className="lg:col-span-2">
          <div style={{ ...eyebrow, marginBottom: 12 }}>Projection — capital disponible vs cible</div>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={activeScenario.series.filter((p) => p.t <= 40)}>
              <defs>
                <linearGradient id="capGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={C.forest} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={C.forest} stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#2A2620" strokeOpacity={0.06} vertical={false} />
              <XAxis dataKey="age" tick={{ fontSize: 10, fill: C.ash }} tickLine={false} axisLine={{ stroke: "#2A2620", strokeOpacity: 0.15 }} />
              <YAxis tick={{ fontSize: 10, fill: C.ash }} tickLine={false} axisLine={false} tickFormatter={(v) => (v / 1000).toFixed(0) + "k"} />
              <Tooltip formatter={(v) => EUR(v)} labelFormatter={(l) => "Âge " + l} contentStyle={{ fontSize: 12, borderRadius: 2 }} />
              <ReferenceLine y={activeScenario.cible} stroke={C.gold} strokeDasharray="4 3" label={{ value: "Cible FIRE", fontSize: 10, fill: C.gold, position: "insideTopRight" }} />
              <Area type="monotone" dataKey="capDisp" stroke={C.forest} fill="url(#capGrad)" strokeWidth={2} name="Capital disponible" />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <Card style={{ padding: 20 }}>
        <div style={{ ...eyebrow, marginBottom: 12 }}>Allocation actuelle du patrimoine</div>
        <div style={{ alignItems: "center", gap: 24, width: "100%" }} className="flex flex-col lg:flex-row">
          <ResponsiveContainer width={220} height={220}>
            <PieChart>
              <Pie data={allocationData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={1}>
                {allocationData.map((_, i) => <Cell key={i} fill={pieColors[i]} />)}
              </Pie>
              <Tooltip formatter={(v) => EUR(v)} />
            </PieChart>
          </ResponsiveContainer>
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, width: "100%" }}>
            {allocationData.map((a, i) => (
              <div key={a.name} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <span style={{ width: 10, height: 10, borderRadius: "50%", background: pieColors[i], flexShrink: 0 }} />
                <span style={{ color: C.inkText, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name}</span>
                <span style={{ fontFamily: FONT_MONO, color: C.ash }}>{EUR(a.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}

/* ============================================================================
   TAB: SCÉNARIOS
============================================================================ */
function ScenariosTab({ state, comparatif, activeScenario }) {
  const data = comparatif.map((c) => ({ nom: c.nom, age: c.age ?? 0, type: c.type }));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card style={{ padding: 20 }}>
        <div style={{ ...eyebrow, marginBottom: 2 }}>Comparateur — âge auquel chaque trajectoire devient possible</div>
        <div style={{ fontSize: 11, color: C.ash, marginBottom: 12 }}>Hypothèse de rendement : {state.scenarioActif.rendementKey} · Coast FIRE = âge auquel arrêter d'épargner suffit déjà</div>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data} layout="vertical" margin={{ left: 10, right: 30 }}>
            <CartesianGrid stroke="#2A2620" strokeOpacity={0.06} horizontal={false} />
            <XAxis type="number" tick={{ fontSize: 10, fill: C.ash }} tickLine={false} axisLine={{ stroke: "#2A2620", strokeOpacity: 0.15 }} domain={[state.profil.ageActuel, "auto"]} />
            <YAxis type="category" dataKey="nom" width={230} tick={{ fontSize: 11, fill: C.inkText }} tickLine={false} axisLine={false} />
            <Tooltip formatter={(v) => v.toFixed(1) + " ans"} contentStyle={{ fontSize: 12, borderRadius: 2 }} />
            <Bar dataKey="age" radius={[0, 3, 3, 0]}>
              {data.map((d, i) => <Cell key={i} fill={d.type === "coast" ? C.goldLight : C.forest} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <div style={{ gap: 12 }} className="grid grid-cols-1 md:grid-cols-3">
        {comparatif.map((c) => (
          <Card key={c.key} style={{ padding: 14 }}>
            <div style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.05em", color: C.ash, marginBottom: 4 }}>{c.type === "coast" ? "Coast FIRE" : "Âge FIRE"}</div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: c.type === "coast" ? C.gold : C.forest }}>{fmtAge(c.age)}</div>
            <div style={{ fontSize: 12, color: C.inkText, marginTop: 4 }}>{c.nom}</div>
          </Card>
        ))}
      </div>

      <Card style={{ padding: 20 }}>
        <div style={{ ...eyebrow, marginBottom: 12 }}>Détail du scénario actif (réglages dans la barre latérale)</div>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={activeScenario.series.filter((p) => p.t <= 40)}>
            <CartesianGrid stroke="#2A2620" strokeOpacity={0.06} vertical={false} />
            <XAxis dataKey="age" tick={{ fontSize: 10, fill: C.ash }} tickLine={false} axisLine={{ stroke: "#2A2620", strokeOpacity: 0.15 }} />
            <YAxis tick={{ fontSize: 10, fill: C.ash }} tickLine={false} axisLine={false} tickFormatter={(v) => (v / 1000).toFixed(0) + "k"} />
            <Tooltip formatter={(v) => EUR(v)} labelFormatter={(l) => "Âge " + l} contentStyle={{ fontSize: 12, borderRadius: 2 }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <ReferenceLine y={activeScenario.cible} stroke={C.gold} strokeDasharray="4 3" />
            <Line type="monotone" dataKey="capDisp" name="Capital disponible" stroke={C.forest} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="capPer" name="Capital PER (verrouillé)" stroke={C.rust} strokeWidth={2} dot={false} strokeDasharray="4 3" />
          </LineChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
}

/* ============================================================================
   TAB: FISCALITÉ
============================================================================ */
function FiscaliteTab({ state, plafondPER }) {
  const economie = plafondPER * state.revenus.tmi;
  const rows = [500, 1000, plafondPER, plafondPER * 4].map((m) => ({ m, eco: m * state.revenus.tmi, cout: m * (1 - state.revenus.tmi) }));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <KPI label="Plafond PER annuel estimé" value={EUR(plafondPER)} sub="10% du revenu net imposable (ou plancher PASS)" accent="gold" />
        <KPI label="Économie d'impôt si plafond versé" value={EUR(economie)} sub={`à TMI ${PCT(state.revenus.tmi, 0)}`} accent="forest" />
        <KPI label="Coût réel net" value={EUR(plafondPER - economie)} sub="versement − économie d'impôt" />
      </div>

      <Card style={{ padding: 20 }}>
        <div style={{ ...eyebrow, marginBottom: 12 }}>Simulation d'économie d'impôt</div>
        <table style={{ width: "100%", fontSize: 12.5, borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 10, textTransform: "uppercase", letterSpacing: "0.05em", color: C.ash, borderBottom: "1px solid rgba(42,38,32,0.1)" }}>
              <th style={{ paddingBottom: 8 }}>Versement</th><th>Économie IR</th><th>Coût réel net</th>
            </tr>
          </thead>
          <tbody style={{ fontFamily: FONT_MONO, color: C.inkText }}>
            {rows.map((r, i) => (
              <tr key={i} style={{ borderBottom: "1px solid rgba(42,38,32,0.05)" }}>
                <td style={{ padding: "8px 0" }}>{EUR(r.m)}</td><td>{EUR(r.eco)}</td><td>{EUR(r.cout)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: "flex", gap: 6, fontSize: 11, color: C.ash, marginTop: 12 }}>
          <Info size={13} style={{ flexShrink: 0, marginTop: 2 }} />
          Le PER n'est pas mobilisable avant la retraite légale (hors cas de déblocage anticipé prévus par la loi) — c'est un outil fiscal, pas un outil de liquidité FIRE.
        </div>
      </Card>

      <Card style={{ padding: 20 }}>
        <div style={{ ...eyebrow, marginBottom: 12 }}>Cohérence des enveloppes fiscales françaises</div>
        <div style={{ gap: 10, fontSize: 12 }} className="grid grid-cols-2 md:grid-cols-4">
          {[
            { nom: "PEA", fisc: "Exonéré IR après 5 ans", note: "plafond de versement 150 000 €" },
            { nom: "PER", fisc: "Déduction à l'entrée, fiscalité à la sortie", note: "bloqué jusqu'à la retraite" },
            { nom: "Assurance-vie", fisc: "Abattement annuel après 8 ans", note: "atout transmission" },
            { nom: "CTO", fisc: "PFU 30% sur gains/dividendes", note: "flexibilité totale, sans niche" },
          ].map((e) => (
            <div key={e.nom} style={{ padding: 10, background: C.paperDim, borderRadius: 3 }}>
              <div style={{ fontWeight: 500, color: C.inkText, marginBottom: 4 }}>{e.nom}</div>
              <div style={{ color: C.ash }}>{e.fisc}</div>
              <div style={{ color: C.ash, fontStyle: "italic", marginTop: 4 }}>{e.note}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ============================================================================
   TAB: PLAN ANNUEL
============================================================================ */
function PlanTab({ epargneAnnuelle, planAnnuel }) {
  const colors = [C.gold, C.forest, C.forestLight, C.ash];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <KPI label="Épargne annuelle disponible à répartir" value={EUR(epargneAnnuelle)} accent="gold" />
      <Card style={{ padding: 20 }}>
        <div style={{ ...eyebrow, marginBottom: 12 }}>Répartition suggérée (ordre de priorité fiscale)</div>
        <div style={{ display: "flex", height: 14, borderRadius: 3, overflow: "hidden", marginBottom: 16 }}>
          {planAnnuel.map((l, i) => (
            <div key={l.nom} style={{ background: colors[i % 4], width: `${epargneAnnuelle > 0 ? (l.montant / epargneAnnuelle) * 100 : 0}%` }} />
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {planAnnuel.map((l, i) => (
            <div key={l.nom} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid rgba(42,38,32,0.05)", fontSize: 13 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 10, height: 10, borderRadius: "50%", background: colors[i % 4], flexShrink: 0 }} />
                <span style={{ color: C.inkText }}>{l.nom}</span>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontFamily: FONT_MONO, color: C.inkText }}>{EUR(l.montant)}</div>
                <div style={{ fontSize: 10, color: C.ash }}>{l.note}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* ============================================================================
   TAB: RAPPORT
============================================================================ */
function RapportTab({ state, baseFin, blend, tauxEpargne, fireNumber, activeScenario, comparatif, plafondPER, planAnnuel }) {
  return (
    <Card style={{ padding: 28, maxWidth: 760, margin: "0 auto", fontFamily: FONT_MONO, fontSize: 13, lineHeight: 1.7, color: C.inkText }}>
      <div style={{ textAlign: "center", marginBottom: 24, paddingBottom: 16, borderBottom: "1px solid rgba(42,38,32,0.15)" }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 24 }}>Rapport patrimonial &amp; FIRE</div>
        <div style={{ color: C.ash, fontSize: 11, marginTop: 4 }}>Généré par FIRE Engine — document indicatif, non un conseil en investissement</div>
      </div>

      <Section title="1. Profil">
        Âge actuel : {state.profil.ageActuel} ans · Horizon Coast FIRE : {state.profil.ageHorizonCoast} ans<br />
        Revenu net annuel estimé : {EUR(state.revenus.salaireBrutAnnuel * (1 - state.revenus.cotisationsPct))} · TMI : {PCT(state.revenus.tmi, 0)}
      </Section>

      <Section title="2. Patrimoine actuel">
        {state.envelopes.map((e) => (
          <div key={e.id} style={{ display: "flex", justifyContent: "space-between" }}><span>{e.label} ({e.cat})</span><span>{EUR(e.montant)}</span></div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, borderTop: "1px solid rgba(42,38,32,0.1)", marginTop: 4, paddingTop: 4 }}>
          <span>Capital financier (FIRE)</span><span>{EUR(baseFin)}</span>
        </div>
      </Section>

      <Section title="3. Indicateurs clés">
        Taux d'épargne réel : {PCT(tauxEpargne)} · Rendement mixte actuel : {PCT(blend)}<br />
        FIRE number ({PCT(state.fire.swr, 1)} SWR, dépense {EUR(state.fire.depenseAnnuelleCible)}/an) : {EUR(fireNumber)}
      </Section>

      <Section title="4. Scénario actif">
        Âge FIRE estimé : {fmtAge(activeScenario.ageFire)} · Coast FIRE estimé : {fmtAge(activeScenario.ageCoast)}<br />
        Capital disponible projeté : {EUR(activeScenario.capitalDispFinal)} (horizon 60 ans) · Capital PER projeté : {EUR(activeScenario.capitalPerFinal)}
      </Section>

      <Section title="5. Comparatif des trajectoires">
        {comparatif.map((c) => (
          <div key={c.key} style={{ display: "flex", justifyContent: "space-between" }}><span>{c.nom}</span><span>{fmtAge(c.age)}</span></div>
        ))}
      </Section>

      <Section title="6. Fiscalité — PER">
        Plafond annuel estimé : {EUR(plafondPER)} · Économie d'impôt si versé : {EUR(plafondPER * state.revenus.tmi)}
      </Section>

      <Section title="7. Plan d'investissement annuel suggéré">
        {planAnnuel.map((l) => (
          <div key={l.nom} style={{ display: "flex", justifyContent: "space-between" }}><span>{l.nom}</span><span>{EUR(l.montant)}</span></div>
        ))}
      </Section>

      <div style={{ fontSize: 10, color: C.ash, marginTop: 24, paddingTop: 16, borderTop: "1px solid rgba(42,38,32,0.1)", fontStyle: "italic" }}>
        Document généré à des fins de simulation personnelle. Les hypothèses de rendement sont indicatives et ne préjugent pas des performances futures. Avant toute décision patrimoniale significative, consultez un Conseiller en Investissements Financiers agréé AMF.
      </div>
    </Card>
  );
}

function Section({ title, children }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em", color: C.gold, marginBottom: 6 }}>{title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>{children}</div>
    </div>
  );
}

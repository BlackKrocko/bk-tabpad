// Tablet Deck – PC-Companion v0.1 (ohne Abhängigkeiten, benötigt Node.js 22 oder neuer)
if (typeof WebSocket === "undefined") { console.log("Bitte Node.js 22 oder neuer installieren: https://nodejs.org"); process.exit(1); }
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto"), { exec } = require("child_process");
const PORT = 8765, VERSION = "1.0.10";
const parentArg = process.argv.find(x => x.startsWith("--parent="));
if (parentArg) setInterval(() => { try { process.kill(+parentArg.slice(9), 0); } catch (e) { if (e.code === "ESRCH") process.exit(0); } }, 3000);
const BASE = process.env.APPDATA || os.homedir();
const DATA = path.join(BASE, "BKTabPad"), OLD_DATA = path.join(BASE, "TabletDeck");
try { if (!fs.existsSync(DATA) && fs.existsSync(OLD_DATA)) fs.renameSync(OLD_DATA, DATA); } catch (e) {}
const ICONS = path.join(DATA, "icons"), SOUNDS = path.join(DATA, "sounds"), CFG = path.join(DATA, "config.json");
fs.mkdirSync(ICONS, { recursive: true }); fs.mkdirSync(SOUNDS, { recursive: true });
const PROF = path.join(DATA, "profiles"); fs.mkdirSync(PROF, { recursive: true });
const profName = n => String(n || "").replace(/[^A-Za-z0-9ÄÖÜäöüß _-]+/g, "").trim().slice(0, 20);
const profFile = n => path.join(PROF, profName(n) + ".json");

let cfg = { token: crypto.randomBytes(9).toString("hex"), obs: { host: "127.0.0.1", port: 4455, password: "" }, deck: null };
try { Object.assign(cfg, JSON.parse(fs.readFileSync(CFG, "utf8"))); } catch (e) {}
// Geheimnisse (OBS-Passwort, Twitch-Schlüssel) liegen verschlüsselt in der config.json (Windows-Datenschutz, nur dieses Windows-Konto kann sie lesen).
// Die Ver- und Entschlüsselung übernimmt BKTabPad.exe --schutz, ohne PowerShell.
const SECRETS = [["obs", "password"], ["twitch", "access"], ["twitch", "refresh"]];
const SCHUTZ = process.env.BKTP_SCHUTZ || (process.platform === "win32" ? path.join(__dirname, "BKTabPad.exe") : "");
const sb64 = x => Buffer.from(String(x), "utf8").toString("base64"), unb64 = x => Buffer.from(x, "base64").toString("utf8");
function schutz(op, arr) {
  if (!arr.length || !SCHUTZ || !fs.existsSync(SCHUTZ)) return null;
  try {
    const out = require("child_process").execFileSync(SCHUTZ, ["--schutz"], { input: [op, ...arr].join("\n") + "\n", timeout: 15000, windowsHide: true, encoding: "utf8" }).split(/\r?\n/);
    return arr.map((_, i) => out[i] && out[i] !== "-" ? out[i] : null);
  } catch (e) { return null; }
}
const secCache = {}, secKeep = {}; // "obs.password" -> { plain, enc }
let secLost = false;
{ const want = SECRETS.filter(([a, b]) => cfg[a] && typeof cfg[a][b] === "string" && cfg[a][b].startsWith("dpapi:"));
  const res = want.length ? schutz("dec", want.map(([a, b]) => cfg[a][b].slice(6))) : [];
  want.forEach(([a, b], i) => { const enc = cfg[a][b].slice(6), r = res && res[i]; if (r !== null && r !== undefined) { cfg[a][b] = unb64(r); secCache[a + "." + b] = { plain: cfg[a][b], enc }; } else { cfg[a][b] = ""; secLost = true; if (!res) secKeep[a + "." + b] = enc; } }); } // Helfer nicht erreichbar: verschlüsselten Wert behalten statt löschen
if (secLost) console.log("Hinweis: Gespeicherte Zugangsdaten (OBS-Passwort oder Twitch) konnten nicht entschlüsselt werden, z. B. nach einem Umzug auf einen anderen PC. Bitte neu eingeben bzw. Twitch neu verbinden.");
if (!cfg.modToken) cfg.modToken = crypto.randomBytes(9).toString("hex");
if (!Array.isArray(cfg.modLinks)) cfg.modLinks = []; // eigene Links pro Mod: { id, name, token }
if (!cfg.modTrust || typeof cfg.modTrust !== "object") cfg.modTrust = {}; // gekoppelte Geräte: Geräte-ID -> { link, name, ua, at }
const modLink = tk => !tk ? null : tk === cfg.modToken ? (cfg.modGeneralOff ? null : { id: "0", name: "" }) : (cfg.modLinks.find(l => l.token === tk) || null); // Mod-Zugang: eigener Schlüssel, standardmäßig aus
function save() {
  const d = Object.assign({}, cfg); for (const [a] of SECRETS) if (cfg[a]) d[a] = Object.assign({}, cfg[a]);
  const todo = SECRETS.filter(([a, b]) => cfg[a] && typeof cfg[a][b] === "string" && cfg[a][b] && !(secCache[a + "." + b] && secCache[a + "." + b].plain === cfg[a][b]));
  const res = todo.length ? schutz("enc", todo.map(([a, b]) => sb64(cfg[a][b]))) : [];
  todo.forEach(([a, b], i) => { if (res && res[i]) secCache[a + "." + b] = { plain: cfg[a][b], enc: res[i] }; });
  for (const [a, b] of SECRETS) { const k = a + "." + b, c = secCache[k]; if (d[a] && d[a][b] && c && c.plain === d[a][b]) d[a][b] = "dpapi:" + c.enc; else if (d[a] && !d[a][b] && secKeep[k]) d[a][b] = "dpapi:" + secKeep[k]; else if (d[a] && d[a][b]) delete secKeep[k]; }
  fs.writeFileSync(CFG, JSON.stringify(d, null, 2));
}
save();

// ---- Mod-Zugang: der Server lässt nur Tasten durch, die du im Deck mit "Mod darf" markiert hast ----
const MODNO = new Set(["Programm starten", "Text einfügen", "Twitch: Chat-Nachricht senden", "Twitch: Ankündigung senden"]); // nie für Mods, auch wenn markiert (Chat schreibt in deinem Namen)
const modSrc = () => { try { return cfg.modProf ? JSON.parse(fs.readFileSync(profFile(cfg.modProf), "utf8")) : (cfg.deck || {}); } catch (e) { return cfg.deck || {}; } };
const modBlocked = c => MODNO.has(c.action) || (Array.isArray(c.steps) && c.steps.some(st => st && MODNO.has(st.a))); // auch Panik-Tasten mit gesperrten Schritten
// Tasten, die den PC selbst steuern, brauchen einmal eine Freigabe im PC-Fenster und gehen nie über den Fernzugriff.
// So kann jemand mit einem geklauten Tablet-Link keine neuen Programme oder Tastenkürzel unterschieben.
const DANGER = new Set(["Programm starten", "Tastenkürzel senden", "Text einfügen"]);
const dSig = (a, v) => JSON.stringify([a, String(v == null ? "" : v)]);
function dangerSigs(action, value, steps) {
  const st = Array.isArray(steps) ? steps : Array.isArray(value) ? value : null;
  if (/Panik-Taste/.test(action || "")) return (st || []).slice(0, 12).filter(x => x && DANGER.has(x.a)).map(x => dSig(x.a, x.v));
  return DANGER.has(action) ? [dSig(action, value)] : [];
}
const dangerPend = new Map(); // Signatur -> { a, v, t }
function dangerCheck(action, value, steps, ext, L) {
  const dz = dangerSigs(action, value, steps); if (!dz.length || L) return;
  if (ext) throw new Error("Tasten, die Programme starten, Tastenkürzel senden oder Text eintippen, funktionieren aus Sicherheitsgründen nur im Heimnetz.");
  const ok = cfg.okDanger || [], miss = dz.filter(x => !ok.includes(x)); if (!miss.length) return;
  for (const x of miss) if (!dangerPend.has(x) && dangerPend.size < 20) { const [a, v] = JSON.parse(x); dangerPend.set(x, { a, v, t: Date.now() }); }
  pcAlert = "Eine Taste möchte den PC steuern (" + miss.map(x => JSON.parse(x)[0]).join(", ") + "). Gib sie im PC-Fenster unter „PC-Tasten freigeben“ frei, wenn du sie selbst angelegt hast.";
  throw new Error("Neue PC-Taste: Bitte einmal am PC im BK-TabPad-Fenster unter „PC-Tasten freigeben“ bestätigen.");
}
if (!Array.isArray(cfg.okDanger)) { // Umstieg: Tasten, die es schon gibt, hast du selbst angelegt – die bleiben freigegeben
  const ok = new Set(), scan = d => { for (const pg of (d && d.pages) || []) for (const c of Object.values(pg.cells || {})) if (c) for (const x of dangerSigs(c.action, c.value, c.steps)) ok.add(x); };
  scan(cfg.deck); try { for (const f of fs.readdirSync(PROF)) if (f.endsWith(".json")) try { scan(JSON.parse(fs.readFileSync(path.join(PROF, f), "utf8"))); } catch (e) {} } catch (e) {}
  cfg.okDanger = [...ok]; save();
}
const cellKey = c => /Panik-Taste/.test(c.action) ? JSON.stringify(["Panik-Taste", c.steps || []]) : JSON.stringify([c.action, c.value || ""]);
function modAllow() {
  const keys = new Set(), vols = new Set();
  for (const pg of modSrc().pages || []) {
    for (const c of Object.values(pg.cells || {})) if (c && c.mod && c.action && !modBlocked(c)) { keys.add(cellKey(c)); if (c.action === "Countdown" && String(c.value || "").includes("|")) { const sc = String(c.value).split("|").slice(1).join("|"); if (sc) keys.add(JSON.stringify(["OBS: Szene wechseln", sc])); } }
    for (const w of pg.widgets || []) if (w && w.mod && Array.isArray(w.inputs)) for (const n of w.inputs) { vols.add(String(n)); keys.add(JSON.stringify(["Audioquelle stumm/laut", String(n)])); }
  }
  return { keys, vols };
}
function modDeck() {
  const d = modSrc(), pages = [];
  for (const pg of d.pages || []) {
    const cells = {};
    for (const [k, c] of Object.entries(pg.cells || {})) if (c && c.mod && !modBlocked(c)) cells[k] = c;
    const widgets = (pg.widgets || []).filter(w => w && w.mod);
    if (Object.keys(cells).length || widgets.length) pages.push({ name: pg.name, cells, widgets });
  }
  if (!pages.length) pages.push({ name: "Mod", cells: {}, widgets: [] });
  return Object.assign({}, d, { pages, cur: 0, starter: false });
}
// ---- Mod-Sicherheit: Freigabe pro Gerät, Tempolimit, Protokoll, Sperre ----
const modSess = new Map(); // Geräte-ID -> { name, state: pending|ok|denied|ended, ua, at }
const modLog = [], MODLOG = path.join(DATA, "mod-protokoll.txt");
const logMod = (d, text) => { const m = modSess.get(d), e = { t: Date.now(), name: m ? m.name : "?", text }; modLog.push(e); if (modLog.length > 200) modLog.shift(); try { fs.appendFileSync(MODLOG, `${new Date(e.t).toLocaleString("de-DE")}  ${e.name}: ${text}\r\n`); } catch (x) {} };
const buckets = new Map();
function tooFast(key, max, perMs) { const now = Date.now(), a = (buckets.get(key) || []).filter(t => now - t < perMs); if (a.length >= max) { buckets.set(key, a); return true; } a.push(now); buckets.set(key, a); return false; }
const badIp = new Map(); // IP -> { n, until }
function ipBlocked(ip) { const b = badIp.get(ip); return !!(b && b.until > Date.now()); }
// Falsche Kopplungscodes pro Mod-Link zählen: 10 in einer Stunde = Link gesperrt (persönlicher Link bekommt einen neuen Schlüssel, allgemeiner Link wird ausgeschaltet)
const linkFails = new Map();
function linkFail(ml) {
  const now = Date.now(), a = (linkFails.get(ml.id) || []).filter(t => now - t < 3600000); a.push(now); linkFails.set(ml.id, a);
  if (a.length < 10) return false;
  linkFails.delete(ml.id);
  if (ml.id === "0") { cfg.modGeneralOff = true; for (const m of modSess.values()) if (m.link === "0" && m.state !== "ok") m.state = "kicked"; }
  else { const l = cfg.modLinks.find(x => x.id === ml.id); if (l) l.token = crypto.randomBytes(9).toString("hex"); for (const m of modSess.values()) if (m.link === ml.id) m.state = "kicked"; }
  save(); pcAlert = `Sicherheit: Für den Mod-Link „${ml.name || "allgemein"}“ wurde 10× ein falscher Kopplungscode eingegeben. Der Link wurde gesperrt.` + (ml.id === "0" ? " Du kannst ihn im PC-Fenster wieder einschalten." : " Im PC-Fenster gibt es dafür einen neuen Link.");
  return true;
}
function ipFail(ip) { const now = Date.now(), b = badIp.get(ip) || { n: 0, first: now, until: 0 }; if (now - b.first > 600000) { b.n = 0; b.first = now; } b.n++; if (b.n >= 10) { b.until = now + 900000; b.n = 0; } badIp.set(ip, b); }
// Zusätzliche Bremse nur für den Fernzugriff: zählt falsche Schlüssel über den Tunnel insgesamt,
// unabhängig von der gemeldeten Absender-IP.
let extFails = [], extBlockUntil = 0;
const extBlocked = () => Date.now() < extBlockUntil;
function extFail() { const now = Date.now(); extFails = extFails.filter(t => now - t < 600000); extFails.push(now); if (extFails.length >= 50) { extBlockUntil = now + 900000; extFails = []; } }
function modEndAll(state) { for (const m of modSess.values()) if (m.state === "ok" || m.state === "pending") m.state = state; closeStreams(); }
// Offene Live-Verbindungen (Pegelanzeige) sofort trennen. Geräte mit gültigem Link verbinden sich automatisch neu, alle anderen nicht.
function closeStreams() { try { for (const c of meterClients) { try { c.s.end(); } catch (e) {} } meterClients.clear(); updateSubs(); } catch (e) {} }
let liveSeen = false, offSince = 0;
setInterval(() => { // Freigaben verfallen, wenn der Stream länger als 5 Minuten aus ist
  const live = !!(obsLive && obsLive.active);
  for (const m of modSess.values()) { if (m.state === "ok" && Date.now() - m.at > 12 * 3600000) m.state = "ended"; if (m.state === "pending" && m.code && Date.now() - m.at > 600000) { m.state = "denied"; m.code = null; m.at = Date.now(); } }
  if (live) { liveSeen = true; offSince = 0; return; }
  if (!liveSeen) return;
  if (!offSince) offSince = Date.now();
  if (Date.now() - offSince > (+process.env.BKTP_GRACE_MS || 300000)) { liveSeen = false; offSince = 0; modEndAll("ended"); }
}, 5000);
// Wer ist gerade verbunden? Eigene Geräte (Besitzer-Link) und Mods, zuletzt gesehen innerhalb von 20 Sekunden
const uaShort = q => { const a = String(q.headers["user-agent"] || ""); return /Silk|KF[A-Z]{2,}/.test(a) ? "Fire-Tablet" : /iPad/.test(a) ? "iPad" : /iPhone/.test(a) ? "iPhone" : /Android/.test(a) ? (/Mobile/.test(a) ? "Android-Handy" : "Android-Tablet") : /Windows/.test(a) ? "Windows-PC" : /Mac OS/.test(a) ? "Mac" : "Gerät"; };
const ownSeen = new Map(); // "ip|gerät" -> { ua, ip, ext, seen }
const whoList = (meKey) => { const now = Date.now(); for (const [k, v] of ownSeen) if (now - v.seen > 60000) ownSeen.delete(k);
  return { own: [...ownSeen.entries()].filter(([, v]) => now - v.seen < 20000).map(([k, v]) => ({ ua: v.ua, ip: v.ext ? "über Fernzugriff" : v.ip, me: k === meKey })),
    mods: [...modSess.entries()].filter(([, m]) => m.state === "ok").map(([d, m]) => ({ d, name: m.name, ua: m.ua, on: now - (m.seen || 0) < 20000, seen: m.seen || 0 })) }; };
const modList = () => [...modSess.entries()].map(([d, m]) => ({ d, name: m.name, state: m.state, ua: m.ua, at: m.at, code: m.state === "pending" && m.code ? m.code : undefined, known: !!(cfg.modTrust[d] && cfg.modTrust[d].link === m.link) }));
const MODPRE = new Set(["/", "/manifest.json", "/api/me", "/api/version", "/api/modreq"]); // ohne Freigabe erreichbar
const QDEF = { mod: ["Mikro zu leise", "Game zu laut", "Chat fragt etwas", "Bild hängt", "Soll ich bannen?", "Alles gut 👍"], own: ["Ja", "Nein", "Timeout", "Bann", "Gleich", "Gesehen 👍"] };
const qClean = (l, d) => { const o = (Array.isArray(l) ? l : []).map(x => String(x).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 40)).filter(Boolean).slice(0, 8); return o.length ? o : d; };
const quick = () => ({ mod: qClean(cfg.modQuick && cfg.modQuick.mod, QDEF.mod), own: qClean(cfg.modQuick && cfg.modQuick.own, QDEF.own) });
const modActs = []; // Mod-Tasten, die auf deine Bestätigung warten
const modCell = (action, value) => { let hit = null; const key = JSON.stringify([/Panik-Taste/.test(action) ? "Panik-Taste" : action, value]); // gibt es die Taste mehrfach, gewinnt die mit Bestätigung
  for (const pg of modSrc().pages || []) for (const c of Object.values(pg.cells || {})) if (c && c.mod && cellKey(c) === key) { if (c.modAsk) return c; hit = hit || c; } return hit; };
const TABACT = new Set(["Live-Tafel öffnen", "Teleprompter öffnen", "Countdown"]); // laufen am Gerät des Mods, brauchen bei "Nur mit Bestätigung" eine Erlaubnis auf Zeit
const modCells = action => { const o = []; for (const pg of modSrc().pages || []) for (const c of Object.values(pg.cells || {})) if (c && c.mod && c.action === action) o.push(c); return o; };
const granted = (ms, action) => { const cs = modCells(action); if (!cs.length) return false; if (cs.some(c => !c.modAsk)) return true; return !!(ms && ms.grants && cs.some(c => (ms.grants[cellKey(c)] || 0) > Date.now())); };
const modHasQueue = () => (modSrc().pages || []).some(pg => (pg.widgets || []).some(w => w && w.mod && w.type === "cpq"));
const modMsgs = []; let msgId = 0; // Nachrichten vom Mod an den Streamer (nur im Arbeitsspeicher)
// Szenenwechsel mit eigenem Übergang: kurz umstellen, wechseln, danach den alten Übergang wiederherstellen
async function sceneWithTr(scene, tr) {
  let old = null; try { old = await obsReq("GetCurrentSceneTransition"); } catch (e) {}
  if (!old || old.transitionName === tr) return obsReq("SetCurrentProgramScene", { sceneName: scene });
  await obsReq("SetCurrentSceneTransition", { transitionName: tr });
  try { await obsReq("SetCurrentProgramScene", { sceneName: scene }); }
  finally { setTimeout(() => obsReq("SetCurrentSceneTransition", { transitionName: old.transitionName }).catch(() => {}), Math.min(5000, (+old.transitionDuration || 300) + 1200)); }
}
// ---- Live-Tafel und Teleprompter ----
const board = { strokes: [], clients: new Set(), vis: false, pin: false, last: 0 };
setInterval(() => { if (board.vis && !board.pin && Date.now() - board.last > 20000) { board.vis = false; boardSend({ op: "vis", on: false }); } }, 5000); // Tablet weg: Tafel ausblenden
const boardSend = m => { const d = `data: ${JSON.stringify(m)}\n\n`; for (const c of board.clients) try { c.write(d); } catch (e) {} };
const BOARDHTML = `<!doctype html><html><head><meta charset="utf-8"><title>BK TabPad Live-Tafel</title><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}canvas{position:absolute;inset:0;width:100%;height:100%}</style></head><body><canvas id="c"></canvas><script>
var c=document.getElementById("c"),x=c.getContext("2d"),S=[];
function size(){c.width=innerWidth;c.height=innerHeight;all()}
function seg(s,a,b){x.globalCompositeOperation=s.er?"destination-out":"source-over";x.strokeStyle=s.c;x.lineWidth=Math.max(1,s.w*c.width);x.lineCap=x.lineJoin="round";x.beginPath();x.moveTo(a[0]*c.width,a[1]*c.height);x.lineTo(b[0]*c.width,b[1]*c.height);x.stroke()}
function one(s,from){if(s.pts.length===1)seg(s,s.pts[0],s.pts[0]);for(var i=Math.max(1,from||1);i<s.pts.length;i++)seg(s,s.pts[i-1],s.pts[i])}
function all(){x.clearRect(0,0,c.width,c.height);S.forEach(function(s){one(s)})}
function on(m){if(m.op==="vis"){c.style.display=m.on?"block":"none";return}if(m.op==="init"){S=m.strokes;c.style.display=m.vis?"block":"none";all()}else if(m.op==="clear"){S=[];all()}else if(m.op==="undo"){S.pop();all()}else if(m.op==="pts"){var s=S.filter(function(q){return q.id===m.id})[0];if(!s){s={id:m.id,c:m.c,w:m.w,er:m.er,pts:[]};S.push(s)}var n=s.pts.length;s.pts=s.pts.concat(m.pts);one(s,n||1);if(!n&&s.pts.length===1)seg(s,s.pts[0],s.pts[0])}}
function go(){var e=new EventSource("/api/board/stream");e.onmessage=function(v){on(JSON.parse(v.data))};e.onerror=function(){e.close();setTimeout(go,2000)}}
addEventListener("resize",size);size();go();
</script></body></html>`;
const hasKey = (mod, action) => !mod || [...modAllow().keys].some(k => k.startsWith(JSON.stringify([action]).slice(0, -1)));
const MODOK = new Set(["/", "/api/rq", "/api/raidcheck", "/api/chatters", "/manifest.json", "/api/board", "/api/prompter", "/api/modmsg", "/api/modreq", "/api/me", "/api/status", "/api/meters", "/api/battery", "/api/version", "/api/icons", "/api/config", "/api/press", "/api/volume"]);

function lanIp() {
  for (const l of Object.values(os.networkInterfaces()))
    for (const a of l || [])
      if (a.family === "IPv4" && !a.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address)) return a.address;
  return "localhost";
}

// ---- QR-Code (lokal erzeugt, braucht kein Internet) ----
const QRCode = require("./qr"), QRL = require("./qr/QRErrorCorrectLevel");
function qrSvg(text) {
  const q = new QRCode(-1, QRL.L); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4},${y + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// ---- Audio-Pegel (OBS-Ereignisse an Tablets weiterreichen) ----
const meterClients = new Set(), levels = {}, levelsAt = {}, muted = {};
const subsMask = () => 4 | 8 | 32 | (meterClients.size ? 65536 : 0); // 4 = Szenen (Umbenennen), 8 = Eingaben (Stumm-Status, Umbenennen), 32 = Filter (Umbenennen), 65536 = Lautstärke-Pegel
function updateSubs() { if (obsWs && obsWs.readyState === 1) { try { obsWs.send(JSON.stringify({ op: 3, d: { eventSubscriptions: subsMask() } })); } catch (e) {} } }
function onObsEvent(d) {
  if (d.eventType === "InputVolumeMeters") {
    for (const i of d.eventData.inputs) {
      let pk = 0; for (const ch of i.inputLevelsMul) pk = Math.max(pk, ch[1] || 0);
      levels[i.inputName] = pk > 0 ? Math.round(200 * Math.log10(pk)) / 10 : -100; levelsAt[i.inputName] = Date.now();
    }
  } else if (d.eventType === "InputMuteStateChanged") muted[d.eventData.inputName] = !!d.eventData.inputMuted;
  else if (d.eventType === "SceneNameChanged") renamed({ kind: "scene", old: d.eventData.oldSceneName, nw: d.eventData.sceneName });
  else if (d.eventType === "InputNameChanged") renamed({ kind: "input", old: d.eventData.oldInputName, nw: d.eventData.inputName });
  else if (d.eventType === "SourceFilterNameChanged") renamed({ kind: "filter", source: d.eventData.sourceName, old: d.eventData.oldFilterName, nw: d.eventData.filterName });
}

// ---- Umbenennungen in OBS: Tasten behalten ihre Funktion ----
let tabSeen = 0, deckRev = 0, renNote = "";
const R_SCENE = ["OBS: Szene wechseln"], R_PAIR = ["OBS: Quelle an/aus", "OBS: Quelle einschalten", "OBS: Quelle ausschalten"],
  R_INPUT = ["Audioquelle stumm/laut", "Mikrofon stumm/laut", "Audioquelle stumm schalten", "Audioquelle laut schalten"],
  R_PIPE = ["OBS: Medienquelle steuern", "OBS: Text ändern", "Lautstärke setzen", "Lautstärke überblenden"], R_FILTER = ["OBS: Filter an/aus"];
function renVal(a, v, e) {
  v = String(v == null ? "" : v);
  if (e.kind === "scene") {
    if (R_SCENE.includes(a)) return v === e.old ? e.nw : null;
    if (R_PAIR.includes(a)) { const i = v.indexOf("/"); return i > 0 && v.slice(0, i).trim() === e.old ? e.nw + v.slice(i) : null; }
  }
  if (e.kind === "scene" || e.kind === "input") {
    if (R_FILTER.includes(a)) { const k = v.lastIndexOf("/"); return k > 0 && v.slice(0, k) === e.old ? e.nw + v.slice(k) : null; }
  }
  if (e.kind === "input") {
    if (R_INPUT.includes(a)) return v === e.old ? e.nw : null;
    if (R_PAIR.includes(a)) { const i = v.indexOf("/"); return i > 0 && v.slice(i + 1).trim() === e.old ? v.slice(0, i + 1) + e.nw : null; }
    if (R_PIPE.includes(a)) { const i = v.indexOf("|"), n = i < 0 ? v : v.slice(0, i); return n === e.old ? e.nw + (i < 0 ? "" : v.slice(i)) : null; }
  }
  if (e.kind === "filter" && R_FILTER.includes(a)) { const k = v.lastIndexOf("/"); return k > 0 && v.slice(0, k) === e.source && v.slice(k + 1) === e.old ? v.slice(0, k + 1) + e.nw : null; }
  return null;
}
function renDeck(d, e) {
  let n = 0; if (!d || !Array.isArray(d.pages)) return 0;
  for (const P of d.pages) {
    for (const c of Object.values(P.cells || {})) {
      if (!c) continue;
      const r = renVal(c.action, c.value, e); if (r !== null) { c.value = r; n++; if (e.lbl && e.kind !== "filter" && c.label === e.old) c.label = e.nw; }
      if (Array.isArray(c.steps)) for (const st of c.steps) { const q = renVal(st.a, st.v, e); if (q !== null) { st.v = q; n++; } }
    }
    if (e.kind === "input") for (const w of P.widgets || []) if (Array.isArray(w.inputs)) w.inputs = w.inputs.map(x => x === e.old ? (n++, e.nw) : x);
  }
  return n;
}
function renamed(e) {
  try {
    if (!e.old || !e.nw || e.old === e.nw) return;
    if (cfg.ren && cfg.ren.on === false) return;
    e.lbl = true;
    if (e.kind === "input") { if (e.old in muted) { muted[e.nw] = muted[e.old]; delete muted[e.old]; } audioAt = 0; }
    let n = renDeck(cfg.deck, e); if (n) save();
    for (const f of fs.readdirSync(PROF).filter(f => f.endsWith(".json"))) {
      try { const fp = path.join(PROF, f), d = JSON.parse(fs.readFileSync(fp, "utf8")), k = renDeck(d, e); if (k) { fs.writeFileSync(fp, JSON.stringify(d)); n += k; } } catch (x) {}
    }
    if (n) { deckRev++; renNote = `„${e.old}“ wurde zu „${e.nw}“. ${n} Taste${n === 1 ? "" : "n"} angepasst.`; }
  } catch (x) {}
}
setInterval(() => {
  if (!meterClients.size) return;
  const now = Date.now();
  for (const c of meterClients) {
    if (now - c.last < c.every - 5) continue; c.last = now;
    const l = {}, m = {};
    for (const n of c.names) { l[n] = (now - (levelsAt[n] || 0) < 600) ? levels[n] : -100; m[n] = !!muted[n]; }
    try { c.s.write("data: " + JSON.stringify({ obs: obsUp, l, m }) + "\n\n"); } catch (e) {}
  }
}, 50);

// ---- OBS WebSocket (Protokoll 5, in OBS 28+ eingebaut) ----
let obs = null, obsWs = null, pend = new Map(), rid = 0;
const sha = s => crypto.createHash("sha256").update(s).digest("base64");
function obsConnect() {
  if (obs) return obs;
  const p = new Promise((res, rej) => {
    const { host, port, password } = cfg.obs;
    const ws = new WebSocket(`ws://${host}:${port}`, "obswebsocket.json");
    obsWs = ws;
    let done = false;
    setTimeout(() => { if (!done) { try { ws.close(); } catch (e) {} rej(new Error("OBS antwortet nicht. Ist der WebSocket-Server aktiv?")); } }, 4000);
    ws.onerror = () => rej(new Error("OBS nicht erreichbar. Läuft OBS und ist der WebSocket-Server aktiv?"));
    ws.onclose = () => {
      obs = null; for (const k of Object.keys(levels)) delete levels[k];
      rej(new Error("OBS hat die Verbindung abgelehnt. Passwort prüfen."));
      for (const q of pend.values()) q.rej(new Error("OBS-Verbindung getrennt"));
      pend.clear();
    };
    ws.onmessage = e => {
      const m = JSON.parse(e.data), d = m.d;
      if (m.op === 0) {
        const id = { rpcVersion: 1, eventSubscriptions: subsMask() };
        if (d.authentication) id.authentication = sha(sha(password + d.authentication.salt) + d.authentication.challenge);
        ws.send(JSON.stringify({ op: 1, d: id }));
      } else if (m.op === 2) { done = true; res(ws); }
      else if (m.op === 5) onObsEvent(d);
      else if (m.op === 7) {
        const q = pend.get(d.requestId);
        if (q) { pend.delete(d.requestId); d.requestStatus.result ? q.res(d.responseData || {}) : q.rej(Object.assign(new Error(d.requestStatus.comment || "OBS-Fehler"), { code: d.requestStatus.code })); }
      }
    };
  });
  obs = p;
  p.catch(() => { if (obs === p) obs = null; });
  return p;
}
async function obsReq(type, data = {}) {
  const ws = await obsConnect();
  return new Promise((res, rej) => {
    const id = String(++rid);
    const t = setTimeout(() => { pend.delete(id); rej(new Error("OBS antwortet nicht")); }, 5000);
    pend.set(id, { res: v => { clearTimeout(t); res(v); }, rej: e => { clearTimeout(t); rej(e); } });
    ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId: id, requestData: data } }));
  });
}

// ---- Aktionen der Tasten ----
// Öffnen ohne Kommandozeile: Der Wert wird nie von einer Shell ausgewertet (kein "&", "|" usw.)
const openUrl = u => require("child_process").spawn("rundll32.exe", ["url.dll,FileProtocolHandler", u], { windowsHide: true, detached: true, stdio: "ignore" }).on("error", () => {}).unref();
function openProg(t) {
  const p = String(t || "").trim().replace(/^"(.*)"$/, "$1");
  if (!p) throw new Error("Trage bei der Taste den Pfad zum Programm ein.");
  if (/[\r\n<>|&^%]/.test(p)) throw new Error("Der Pfad enthält unerlaubte Zeichen.");
  const bare = /^[\w .()-]+\.exe$/i.test(p); // z. B. "notepad.exe": Windows sucht das Programm selbst
  if (!bare && (!/^[a-z]:\\/i.test(p) || !fs.existsSync(p))) throw new Error("Programm nicht gefunden: " + p + ". Trage den vollständigen Pfad ein, zum Beispiel C:\\Programme\\…\\programm.exe.");
  require("child_process").spawn("explorer.exe", [p], { windowsHide: true, detached: true, stdio: "ignore" }).on("error", () => {}).unref();
}
const soon = () => { throw new Error("Kommt in Version 0.2"); };
const ACTIONS = {
  "OBS: Szene wechseln": v => obsReq("SetCurrentProgramScene", { sceneName: v }),
  "OBS: Stream starten/stoppen": () => obsReq("ToggleStream"),
  "OBS: Aufnahme starten/stoppen": () => obsReq("ToggleRecord"),
  "Audioquelle stumm/laut": v => obsReq("ToggleInputMute", { inputName: v }),
  "Mikrofon stumm/laut": v => obsReq("ToggleInputMute", { inputName: v }),
  "OBS: Quelle an/aus": async v => {
    const [sceneName, sourceName] = String(v).split("/").map(s => s.trim());
    const { sceneItemId } = await obsReq("GetSceneItemId", { sceneName, sourceName });
    const { sceneItemEnabled } = await obsReq("GetSceneItemEnabled", { sceneName, sceneItemId });
    return obsReq("SetSceneItemEnabled", { sceneName, sceneItemId, sceneItemEnabled: !sceneItemEnabled });
  },
  "Webseite öffnen": v => { v = String(v || "").trim(); if (!/^https?:\/\/[^\s"<>]+$/i.test(v)) throw new Error("Adresse muss mit http:// oder https:// beginnen"); openUrl(v); },
  "Programm starten": v => openProg(v),
  "Tastenkürzel senden": soon,
  "Sound abspielen": soon,
  // Nur als Schritte der Panik-Taste wählbar:
  "Audioquelle stumm schalten": v => obsReq("SetInputMute", { inputName: v, inputMuted: true }),
  "Audioquelle laut schalten": v => obsReq("SetInputMute", { inputName: v, inputMuted: false }),
  "OBS: Quelle einschalten": v => setItem(v, true),
  "OBS: Quelle ausschalten": v => setItem(v, false),
  "Medientaste senden": v => mediaKey(v),
};
async function setItem(v, on) {
  const [sceneName, sourceName] = String(v).split("/").map(s => s.trim());
  const { sceneItemId } = await obsReq("GetSceneItemId", { sceneName, sourceName });
  return obsReq("SetSceneItemEnabled", { sceneName, sceneItemId, sceneItemEnabled: on });
}
// ---- Windows-Tastendrücke (Medientasten, Tastenkürzel, Text einfügen) ----
const MEDIA = { "Play/Pause": 0xB3, "Nächster Titel": 0xB0, "Vorheriger Titel": 0xB1, "Stopp": 0xB2, "Stumm": 0xAD, "Leiser": 0xAE, "Lauter": 0xAF };
// Tastendrücke, Text und Sounds laufen über die Windows PowerShell (wie bis Version 1.0.7)
const ps = script => new Promise((res, rej) => {
  if (process.platform !== "win32") return rej(new Error("Das geht nur unter Windows"));
  const enc = Buffer.from(script, "utf16le").toString("base64");
  require("child_process").execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", enc], { windowsHide: true, timeout: 15000 }, e => e ? rej(new Error("Windows-Befehl fehlgeschlagen")) : res());
});
const PSKEY = `Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte b,byte s,uint f,int e); [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint c,uint t);' -Name K -Namespace W;
function KD($v,$x){[W.K]::keybd_event($v,[W.K]::MapVirtualKey($v,0),$x,0)} function KU($v,$x){[W.K]::keybd_event($v,[W.K]::MapVirtualKey($v,0),$x+2,0)}`;
const pressKeys = (mods, vk, ext) => ps(`${PSKEY}\n$m=@(${mods.join(",") || ""}); foreach($v in $m){KD $v 0}; KD ${vk} ${ext ? 1 : 0}; Start-Sleep -Milliseconds 40; KU ${vk} ${ext ? 1 : 0}; [array]::Reverse($m); foreach($v in $m){KU $v 0}`);
// Play/Pause, Weiter, Zurück und Stopp gehen direkt an die Windows-Mediensteuerung (SMTC).
// So erreichen sie auch Browser wie Firefox, Chrome und Edge (YouTube, Twitch …) und nicht nur Spotify.
// Es wird bevorzugt die Quelle gesteuert, die gerade spielt. Klappt das nicht, wird wie früher eine Medientaste gedrückt.
const SMTC = { "Play/Pause": "TryTogglePlayPauseAsync", "Nächster Titel": "TrySkipNextAsync", "Vorheriger Titel": "TrySkipPreviousAsync", "Stopp": "TryStopAsync" };
const smtcScript = (fn, vk) => `${PSKEY}
$ok=$false
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $at=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
  function Aw($op,[Type]$t){ $tk=$at.MakeGenericMethod($t).Invoke($null,@($op)); [void]$tk.Wait(4000); $tk.Result }
  $MT=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
  $mgr=Aw ($MT::RequestAsync()) $MT
  $all=@($mgr.GetSessions())
  $s=$all | Where-Object { $_.GetPlaybackInfo().PlaybackStatus -eq 'Playing' } | Select-Object -First 1
  if(-not $s){ $s=$mgr.GetCurrentSession() }
  if(-not $s -and $all.Count -gt 0){ $s=$all[0] }
  if($s){ $ok=[bool](Aw ($s.${fn}()) ([bool])) }
} catch { $ok=$false }
if(-not $ok){ KD ${vk} 1; Start-Sleep -Milliseconds 40; KU ${vk} 1 }`;
const mediaKey = v => SMTC[v] ? ps(smtcScript(SMTC[v], MEDIA[v])) : MEDIA[v] ? pressKeys([], MEDIA[v], true) : Promise.reject(new Error("Unbekannte Medientaste"));
const MODS = { strg: 0xA2, ctrl: 0xA2, alt: 0xA4, umschalt: 0xA0, shift: 0xA0, win: 0x5B };
const NAMED = { enter: 13, eingabe: 13, esc: 27, escape: 27, leertaste: 32, space: 32, tab: 9, pos1: 36, home: 36, ende: 35, end: 35, entf: 46, delete: 46, einfg: 45, insert: 45, bildauf: 33, bildab: 34, hoch: 38, runter: 40, links: 37, rechts: 39, rücktaste: 8, backspace: 8, pause: 19, druck: 44 };
const EXT = new Set([33, 34, 35, 36, 37, 38, 39, 40, 45, 46]);
function parseHotkey(v) {
  const parts = String(v).split("+").map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!parts.length) throw new Error("Bitte ein Tastenkürzel eintragen, z. B. Strg+Alt+F13");
  const key = parts.pop(), mods = parts.map(m => { if (!MODS[m]) throw new Error(`Unbekannte Taste „${m}“. Erlaubt: Strg, Alt, Umschalt, Win`); return MODS[m]; });
  let vk;
  if (/^[a-z]$/.test(key)) vk = key.toUpperCase().charCodeAt(0);
  else if (/^[0-9]$/.test(key)) vk = key.charCodeAt(0);
  else if (/^f([1-9]|1\d|2[0-4])$/.test(key)) vk = 0x70 + (+key.slice(1)) - 1;
  else if (/^num[0-9]$/.test(key)) vk = 0x60 + (+key[3]);
  else if (NAMED[key]) vk = NAMED[key];
  else throw new Error(`Unbekannte Taste „${key}“`);
  return { mods, vk, ext: EXT.has(vk) };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64 = t => Buffer.from(String(t), "utf8").toString("base64");
const kids = new Set();
function playSound(name) {
  const f = path.join(SOUNDS, path.basename(String(name)));
  if (!name || !fs.existsSync(f)) throw new Error(`Sound „${name}“ nicht gefunden. Im PC-Fenster unter „Sounds“ hinzufügen.`);
  if (process.platform !== "win32") throw new Error("Sounds gehen nur unter Windows");
  const script = `Add-Type -AssemblyName presentationCore; $f=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(f)}')); $p=New-Object System.Windows.Media.MediaPlayer; $p.Open([uri]$f); $p.Play(); $n=0; while(-not $p.NaturalDuration.HasTimeSpan -and $n -lt 50){Start-Sleep -Milliseconds 100;$n++}; if($p.NaturalDuration.HasTimeSpan){Start-Sleep -Milliseconds ([int]$p.NaturalDuration.TimeSpan.TotalMilliseconds+300)}`;
  const c = require("child_process").execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { windowsHide: true, timeout: 600000 }, () => kids.delete(c));
  kids.add(c);
}
const two = (v, sep) => { const i = String(v).indexOf(sep); return i < 0 ? [String(v), ""] : [v.slice(0, i), v.slice(i + sep.length)]; };
const MEDIA_ACT = { "Abspielen": "PLAY", "Pause": "PAUSE", "Stopp": "STOP", "Neustart": "RESTART" };
Object.assign(ACTIONS, {
  "Medientaste senden": v => mediaKey(v),
  "Tastenkürzel senden": v => { const k = parseHotkey(v); return pressKeys(k.mods, k.vk, k.ext); },
  "Sound abspielen": v => playSound(v),
  "Sounds stoppen": () => { for (const c of kids) { try { c.kill(); } catch (e) {} } kids.clear(); },
  "Text einfügen": v => {
    if (!String(v).trim()) throw new Error("Bitte einen Text eintragen");
    return ps(`${PSKEY}\nSet-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64(String(v).slice(0, 1000))}'))); Start-Sleep -Milliseconds 150; KD 0xA2 0; KD 0x56 0; Start-Sleep -Milliseconds 40; KU 0x56 0; KU 0xA2 0`);
  },
  "Warten (Sekunden)": v => sleep(Math.min(600, Math.max(0, +String(v).replace(",", ".") || 0)) * 1000),
  "OBS: Replay speichern": async () => {
    let st; try { st = await obsReq("GetReplayBufferStatus"); } catch (e) { throw new Error("Replay-Puffer nicht eingerichtet. In OBS: Einstellungen > Ausgabe > Wiedergabepuffer aktivieren."); }
    if (!st.outputActive) throw new Error("Replay-Puffer läuft nicht. Starte ihn in OBS oder mit der Taste „Replay-Puffer an/aus“.");
    return obsReq("SaveReplayBuffer");
  },
  "OBS: Replay-Puffer an/aus": () => obsReq("ToggleReplayBuffer"),
  "Goldener Moment": async v => { // Replay sichern + Kapitelmarke + Zeile in der Highlight-Liste
    const done = [], t = async (name, f) => { try { await f(); done.push(name); } catch (e) {} };
    let st = {}, rc = {}, sc = "", dir = "";
    try { st = await obsReq("GetStreamStatus"); } catch (e) {} try { rc = await obsReq("GetRecordStatus"); } catch (e) {}
    try { sc = (await obsReq("GetCurrentProgramScene")).currentProgramSceneName || ""; } catch (e) {}
    try { dir = (await obsReq("GetRecordDirectory")).recordDirectory || ""; } catch (e) {}
    await t("Replay", async () => { const r = await obsReq("GetReplayBufferStatus"); if (!r.outputActive) throw 0; await obsReq("SaveReplayBuffer"); });
    await t("Kapitelmarke", async () => { if (!rc.outputActive) throw 0; await obsReq("CreateRecordChapter", { chapterName: v || "Goldener Moment" }); });
    if (twOn()) await t("Twitch-Marker", () => tw("POST", "/streams/markers", { user_id: cfg.twitch.userId, description: String(v || "Goldener Moment").slice(0, 140) }));
    const tc = x => x && x.outputActive && x.outputTimecode ? String(x.outputTimecode).split(".")[0] : "-";
    const line = `${new Date().toLocaleString("de-DE")} | Stream ${tc(st)} | Aufnahme ${tc(rc)} | Szene: ${sc || "-"} | ${v || "Goldener Moment"} | gesichert: ${done.join(" + ") || "nur Notiz"}\r\n`;
    let file = path.join(DATA, "Highlights.txt");
    if (dir) try { fs.appendFileSync(path.join(dir, "Highlights.txt"), line); file = ""; } catch (e) {}
    if (file) fs.appendFileSync(file, line);
    sessAdd("golden", { note: v || "Goldener Moment", done: done.join(" + ") });
    if (done.includes("Twitch-Marker")) sessAdd("markers", { note: v || "Goldener Moment" });
    return { note: done.length ? done.join(" + ") + " + Notiz" : "Nur Notiz gespeichert (kein Replay-Puffer, keine Aufnahme)" };
  },
  "OBS: Kapitelmarke setzen": async v => {
    let rc = null; try { rc = await obsReq("GetRecordStatus"); } catch (e) {}
    if (rc && !rc.outputActive) throw new Error("Kapitelmarke nicht möglich: Es läuft gerade keine Aufnahme.");
    try { await obsReq("CreateRecordChapter", v ? { chapterName: v } : {}); }
    catch (e) { if (e.code === 600) throw e; throw new Error("Kapitelmarke nicht möglich: Stelle in OBS unter Einstellungen > Ausgabe > Aufnahme das Aufnahmeformat „Hybrid MP4“ ein und starte die Aufnahme neu."); }
  },
  "OBS: Übergang wählen": v => obsReq("SetCurrentSceneTransition", { transitionName: v }),
  "OBS: Studio-Modus an/aus": async () => { const { studioModeEnabled } = await obsReq("GetStudioModeEnabled"); return obsReq("SetStudioModeEnabled", { studioModeEnabled: !studioModeEnabled }); },
  "OBS: Studio-Übergang auslösen": () => obsReq("TriggerStudioModeTransition"),
  "OBS: Virtuelle Kamera an/aus": () => obsReq("ToggleVirtualCam"),
  "OBS: Filter an/aus": async v => {
    const k = String(v).lastIndexOf("/"), sourceName = String(v).slice(0, k), filterName = String(v).slice(k + 1);
    const { filterEnabled } = await obsReq("GetSourceFilter", { sourceName, filterName });
    return obsReq("SetSourceFilterEnabled", { sourceName, filterName, filterEnabled: !filterEnabled });
  },
  "OBS: Medienquelle steuern": v => {
    const [inputName, a] = two(v, "|"); if (!MEDIA_ACT[a]) throw new Error("Bitte eine Aktion wählen (Abspielen, Pause, Stopp, Neustart)");
    return obsReq("TriggerMediaInputAction", { inputName, mediaAction: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_" + MEDIA_ACT[a] });
  },
  "OBS: Text ändern": v => { const [inputName, text] = two(v, "|"); return obsReq("SetInputSettings", { inputName, inputSettings: { text }, overlay: true }); },
  "OBS: Szenensammlung wechseln": v => obsReq("SetCurrentSceneCollection", { sceneCollectionName: v }),
  "OBS: Profil wechseln": v => obsReq("SetCurrentProfile", { profileName: v }),
  "Lautstärke setzen": v => { const [inputName, pc] = two(v, "|"); return obsReq("SetInputVolume", { inputName, inputVolumeDb: pcToDb(+pc) }); },
});
const fades = new Map();
ACTIONS["Lautstärke überblenden"] = async v => { // "Quelle|Ziel Sekunden": gleitet in kleinen Schritten zum Zielwert
  const [inputName, rest] = two(v, "|"), nums = String(rest || "").replace(/,/g, ".").match(/[\d.]+/g) || [], to = Math.min(100, Math.max(0, +nums[0] || 0)), sec = Math.min(60, Math.max(0.2, +nums[1] || 2));
  if (!nums.length) throw new Error("Trage Zielwert und Sekunden ein, zum Beispiel: 20 3");
  const cur = await obsReq("GetInputVolume", { inputName }), from = dbToPc(cur.inputVolumeDb), steps = Math.max(2, Math.round(sec * 20)), id = Symbol();
  fades.set(inputName, id);
  (async () => { for (let i = 1; i <= steps; i++) { await new Promise(r => setTimeout(r, sec * 1000 / steps)); if (fades.get(inputName) !== id) return; try { await obsReq("SetInputVolume", { inputName, inputVolumeDb: pcToDb(from + (to - from) * i / steps) }); } catch (e) { return; } } if (fades.get(inputName) === id) fades.delete(inputName); })();
};
const pcToDb = p => p <= 0 ? -100 : Math.round((-60 + 60 * Math.min(100, p) / 100) * 10) / 10;
const dbToPc = d => d <= -60 ? 0 : Math.round((d + 60) / 60 * 100);
// Panik-Taste: führt mehrere Schritte nacheinander aus; ein Fehler stoppt die übrigen nicht.
// ---- Twitch-Anbindung: Anmeldung per Geräte-Code. Die Schlüssel bleiben auf diesem PC. ----
const TW_BUILTIN = "7zf7v26es0govceaeftm62snjkj1ch"; // feste Client-ID für die Weitergabe (öffentlich, kein Geheimnis)
const TW_ID = process.env.BKTP_TW_ID || "https://id.twitch.tv/oauth2", TW_API = process.env.BKTP_TW_API || "https://api.twitch.tv/helix";
const TW_SCOPES = "moderator:manage:shield_mode channel:read:ads channel:manage:ads moderator:manage:blocked_terms channel:manage:raids user:read:chat user:write:chat moderator:read:followers channel:manage:broadcast channel:edit:commercial clips:edit moderator:manage:announcements moderator:manage:shoutouts moderator:manage:chat_settings moderator:manage:chat_messages moderator:manage:banned_users channel:read:redemptions channel:manage:redemptions";
if (!cfg.twitch) cfg.twitch = {};
const twClient = () => TW_BUILTIN || String(cfg.twitch.clientId || "").trim();
const twOn = () => !!(cfg.twitch.access && cfg.twitch.userId && twClient());
let twFlow = null, twInfo = null, twErr = "";
const twForm = o => Object.keys(o).map(k => encodeURIComponent(k) + "=" + encodeURIComponent(o[k])).join("&");
async function twPost(url, o) { const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: twForm(o) }); let j = {}; try { j = await r.json(); } catch (e) {} return { status: r.status, j }; }
function twOut(msg) { ircStop(); cfg.twitch = { clientId: cfg.twitch.clientId || "" }; twInfo = null; twErr = msg || ""; save(); }
let twRefreshing = null;
function twRefresh() { // Refresh-Schlüssel gelten nur einmal: nie zwei Erneuerungen gleichzeitig
  if (twRefreshing) return twRefreshing;
  twRefreshing = (async () => { try { const { status, j } = await twPost(TW_ID + "/token", { client_id: twClient(), grant_type: "refresh_token", refresh_token: cfg.twitch.refresh || "" });
    if (status === 200 && j.access_token) { cfg.twitch.access = j.access_token; if (j.refresh_token) cfg.twitch.refresh = j.refresh_token; save(); return true; }
    if (status === 400 || status === 401) twOut("Die Twitch-Anmeldung ist abgelaufen. Bitte im PC-Fenster neu verbinden."); return false;
  } catch (e) { return false; } finally { twRefreshing = null; } })();
  return twRefreshing;
}
async function tw(method, pathq, bodyObj, retry) {
  if (!twOn()) throw new Error("Twitch ist nicht verbunden. Verbinde es im PC-Fenster.");
  let r; try { r = await fetch(TW_API + pathq, { method, headers: Object.assign({ Authorization: "Bearer " + cfg.twitch.access, "Client-Id": twClient() }, bodyObj ? { "Content-Type": "application/json" } : {}), body: bodyObj ? JSON.stringify(bodyObj) : undefined }); }
  catch (e) { throw new Error("Twitch ist nicht erreichbar. Prüfe die Internetverbindung."); }
  if (r.status === 401 && !retry) { if (await twRefresh()) return tw(method, pathq, bodyObj, true); throw new Error(twErr || "Twitch-Anmeldung fehlgeschlagen."); }
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (r.status >= 400) { const m = String(j.message || "");
    throw new Error(r.status === 429 ? "Twitch: zu viele Anfragen, bitte kurz warten." : /scope/i.test(m) ? "Twitch: Dafür fehlt eine Berechtigung. Verbinde Twitch im PC-Fenster neu." : /streaming live|not live|is not live|offline/i.test(m) ? "Twitch: Das geht nur, während du live bist." : /partner|affiliate/i.test(m) ? "Twitch: Das geht nur für Affiliates und Partner." : /cooldown|too many|recently/i.test(m) ? "Twitch: Das geht gerade noch nicht wieder, bitte später erneut versuchen." : "Twitch: " + (m || "Fehler " + r.status)); }
  return j;
}
const twB = () => "broadcaster_id=" + cfg.twitch.userId, twBM = () => twB() + "&moderator_id=" + cfg.twitch.userId;
async function twUser(login) { const l = String(login || "").trim().replace(/^@/, "").toLowerCase(); if (!/^[a-z0-9_]{2,25}$/.test(l)) throw new Error("Trage einen gültigen Twitch-Namen ein."); const j = await tw("GET", "/users?login=" + l); if (!j.data || !j.data[0]) throw new Error("Twitch kennt den Kanal „" + l + "“ nicht."); return j.data[0]; }
async function twPoll() { if (!twOn()) { twInfo = null; return; }
  try { const [st, ch, fo] = await Promise.all([tw("GET", "/streams?user_id=" + cfg.twitch.userId), tw("GET", "/channels?" + twB()), tw("GET", "/channels/followers?first=20&" + twB()).catch(() => null)]);
    if (fo && Array.isArray(fo.data)) { const ids = fo.data.map(x => x.user_id); if (followSeen) for (const f of fo.data.slice().reverse()) if (!followSeen.has(f.user_id)) { tevAdd("follow", f.user_name || f.user_login, f.user_login, "folgt dir jetzt"); sessAdd("follows", { name: f.user_name || f.user_login }); }
      followSeen = new Set([...(followSeen || []), ...ids]); }
    const s0 = st.data && st.data[0], c0 = (ch.data && ch.data[0]) || {};
    if (s0 && sess) { sess.peak = Math.max(sess.peak, s0.viewer_count || 0); sess.title = c0.title || sess.title; sess.game = c0.game_name || sess.game; }
    ircStart(); raidCheckAll();
    twInfo = { live: !!s0, viewers: s0 ? s0.viewer_count : 0, since: s0 ? s0.started_at : "", title: c0.title || "", game: c0.game_name || "", followers: fo ? fo.total : null, at: Date.now() }; twErr = "";
  } catch (e) { if (twOn()) twErr = e.message; } }
setInterval(twPoll, 30000); setTimeout(twPoll, 3000);
Object.assign(ACTIONS, {
  "Twitch: Chat-Nachricht senden": async v => { if (!String(v).trim()) throw new Error("Trage bei der Taste eine Nachricht ein."); const j = await tw("POST", "/chat/messages", { broadcaster_id: cfg.twitch.userId, sender_id: cfg.twitch.userId, message: String(v).slice(0, 500) }); const d = j.data && j.data[0]; if (d && d.is_sent === false) throw new Error("Twitch hat die Nachricht abgelehnt" + (d.drop_reason && d.drop_reason.message ? ": " + d.drop_reason.message : ".")); },
  "Twitch: Ankündigung senden": v => { if (!String(v).trim()) throw new Error("Trage bei der Taste einen Text ein."); return tw("POST", "/chat/announcements?" + twBM(), { message: String(v).slice(0, 500), color: "primary" }); },
  "Twitch: Marker setzen": async v => { await tw("POST", "/streams/markers", Object.assign({ user_id: cfg.twitch.userId }, v ? { description: String(v).slice(0, 140) } : {})); sessAdd("markers", { note: v || "Marker" }); },
  "Twitch: Clip erstellen": async () => { const j = await tw("POST", "/clips?" + twB()); const d = j.data && j.data[0]; if (d && d.id) { fs.appendFileSync(path.join(DATA, "Twitch-Clips.txt"), `${new Date().toLocaleString("de-DE")}  https://clips.twitch.tv/${d.id}\r\n`); sessAdd("clips", { url: "https://clips.twitch.tv/" + d.id }); } return { note: "Clip wird erstellt, der Link steht in Twitch-Clips.txt" }; },
  "Twitch: Werbung starten": async v => { const len = [30, 60, 90, 120, 150, 180].includes(+v) ? +v : 60; await tw("POST", "/channels/commercial", { broadcaster_id: cfg.twitch.userId, length: len }); return { note: "Werbung läuft (" + len + " Sekunden)" }; },
  "Twitch: Titel ändern": async v => { if (!String(v).trim()) throw new Error("Trage bei der Taste den neuen Titel ein."); await tw("PATCH", "/channels?" + twB(), { title: String(v).slice(0, 140) }); twPoll(); },
  "Twitch: Kategorie ändern": async v => { const q = String(v).trim(); if (!q) throw new Error("Trage bei der Taste ein Spiel oder eine Kategorie ein."); const j = await tw("GET", "/search/categories?first=10&query=" + encodeURIComponent(q)); const l = j.data || [], g = l.find(x => x.name.toLowerCase() === q.toLowerCase()) || l[0]; if (!g) throw new Error("Twitch kennt die Kategorie „" + q + "“ nicht."); await tw("PATCH", "/channels?" + twB(), { game_id: g.id }); twPoll(); return { note: "Kategorie: " + g.name }; },
  "Twitch: Shoutout": async v => { const u = await twUser(v); await tw("POST", "/chat/shoutouts?from_broadcaster_id=" + cfg.twitch.userId + "&to_broadcaster_id=" + u.id + "&moderator_id=" + cfg.twitch.userId); sessAdd("shout", { login: u.login }); return { note: "Shoutout an " + u.display_name }; },
  "Twitch: Chat-Modus umschalten": async v => { const map = { "Nur Emotes": "emote_mode", "Nur Follower": "follower_mode", "Nur Abonnenten": "subscriber_mode", "Langsamer Modus": "slow_mode" }, k = map[v]; if (!k) throw new Error("Wähle bei der Taste einen Chat-Modus."); const cur = await tw("GET", "/chat/settings?" + twBM()), on = !((cur.data && cur.data[0] && cur.data[0][k]) || false); await tw("PATCH", "/chat/settings?" + twBM(), Object.assign({ [k]: on }, k === "slow_mode" && on ? { slow_mode_wait_time: 30 } : {})); return { note: v + (on ? " an" : " aus") }; },
  "Twitch: Chat leeren": () => tw("DELETE", "/moderation/chat?" + twBM()),
  "Twitch: Timeout": async v => { let o = v && typeof v === "object" ? v : null; if (!o) try { const j = JSON.parse(v); if (j && typeof j === "object") o = j; } catch (e) {}
    const user = String(o ? o.user || "" : v || "").trim().replace(/^@/, ""), min = Math.min(60, Math.max(1, Math.round(+(o && o.min) || 10))), reason = String((o && o.reason) || "").trim().slice(0, 200) || "BK TabPad";
    if (!user) throw new Error("Bitte einen Twitch-Namen eintragen.");
    const u = await twUser(user); await tw("POST", "/moderation/bans?" + twBM(), { data: { user_id: u.id, duration: min * 60, reason } }); return { note: "Timeout für " + u.display_name + " (" + min + " Min.)" }; },
  "Twitch: Timeout (10 Minuten)": async v => ACTIONS["Twitch: Timeout"](v)
});

// ---- Twitch-Ereignisse, Chat am PC, Hype, Stammgäste, Spoiler-Schild, Raid-Ampel, Stream-Report ----
let followSeen = null;
const tev = []; let tevId = 0;
function tevAdd(type, name, login, text, extra) { tev.push(Object.assign({ id: ++tevId, t: Date.now(), type, name: String(name || ""), login: String(login || ""), text: String(text || "") }, extra || {})); if (tev.length > 40) tev.shift(); }
const twSet = () => ({ hype: Object.assign({ on: true, sens: "mittel", auto: false }, cfg.hypeSet), radar: Object.assign({ on: true, min: 3, friends: "" }, cfg.radarSet) });
// Stream-Sitzung für den Report
let sess = null, sessOff = 0;
function sessAdd(k, o) { if (!sess) return; (sess[k] = sess[k] || []).push(Object.assign({ t: Date.now() }, o)); if (sess[k].length > 500) sess[k].shift(); }
setInterval(() => {
  const live = obsUp ? !!(obsLive && obsLive.active) : !!(twInfo && twInfo.live);
  if (live) { sessOff = 0; if (!sess) { sess = { start: Date.now(), peak: 0, title: "", game: "", seen: new Set() }; } return; }
  if (!sess) return; if (!sessOff) sessOff = Date.now();
  if (Date.now() - sessOff > (+process.env.BKTP_SESS_GRACE || 60000)) { const s0 = sess, offAt = sessOff; sess = null; sessOff = 0; writeReport(s0, offAt).catch(() => {}); }
}, 5000);
const hx = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
async function writeReport(S0, endAt) {
  const end = endAt || Date.now(), off = t => { const m = Math.max(0, Math.floor((t - S0.start) / 60000)); return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0"); };
  const d = new Date(S0.start), two = n => String(n).padStart(2, "0"), stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`;
  const L = k => S0[k] || [], sec = (title, rows, empty) => `<h2>${title} <small>${rows.length}</small></h2>` + (rows.length ? `<ul>${rows.join("")}</ul>` : `<p class="m">${empty}</p>`);
  const shouted = new Set(L("shout").map(x => x.login.toLowerCase()));
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Stream-Report ${stamp}</title><style>body{font-family:Segoe UI,Arial,sans-serif;background:#101214;color:#e8eaed;max-width:860px;margin:30px auto;padding:0 20px;line-height:1.45}h1{margin:0}h2{border-bottom:1px solid #2a2f35;padding-bottom:4px;margin-top:28px}h2 small{color:#7dd34f;font-size:.7em}.m{color:#9aa0a6}ul{padding-left:20px}li{margin:3px 0}a{color:#7dd34f}.k{display:inline-block;background:#1c2126;border:1px solid #2a2f35;border-radius:10px;padding:10px 14px;margin:6px 8px 0 0}.k b{display:block;font-size:1.4em}.w{color:#f2b84b}</style></head><body>
<h1>Stream-Report</h1><p class="m">${hx(d.toLocaleString("de-DE"))} · Dauer ${off(end)} h${S0.title ? " · " + hx(S0.title) : ""}${S0.game ? " · " + hx(S0.game) : ""}</p>
<div><span class="k"><b>${S0.peak || "–"}</b>Spitze Zuschauer</span><span class="k"><b>${L("follows").length}</b>neue Follower</span><span class="k"><b>${L("subs").length}</b>Subs</span><span class="k"><b>${L("raids").length}</b>Raids</span><span class="k"><b>${L("golden").length + L("clips").length}</b>Highlights</span></div>
${sec("Goldene Momente", L("golden").map(x => `<li>nach ${off(x.t)} h: ${hx(x.note)} <span class="m">(${hx(x.done || "nur Notiz")})</span></li>`), "Keine. Tipp: Lege dir eine Taste „Goldener Moment“ an.")}
${sec("Twitch-Clips", L("clips").map(x => `<li>nach ${off(x.t)} h: <a href="${hx(x.url)}">${hx(x.url)}</a></li>`), "Keine Clips über BK TabPad.")}
${sec("Hype-Momente im Chat", L("hype").map(x => `<li>nach ${off(x.t)} h: ${x.n} Nachrichten in 10 Sekunden${x.saved ? " · gespeichert" : ""}</li>`), "Kein Hype erkannt.")}
${sec("Marker", L("markers").map(x => `<li>nach ${off(x.t)} h: ${hx(x.note)}</li>`), "Keine Marker.")}
${sec("Raids", L("raids").map(x => `<li>${hx(x.name)} mit ${x.viewers} Zuschauern${shouted.has(String(x.login).toLowerCase()) ? " · Shoutout gegeben" : ' · <span class="w">noch kein Shoutout</span>'}</li>`), "Keine Raids.")}
${sec("Neue Follower", L("follows").map(x => `<li>${hx(x.name)}</li>`), "Keine neuen Follower erkannt.")}
${sec("Subs und Geschenk-Subs", L("subs").map(x => `<li>${hx(x.name)}: ${hx(x.text)}</li>`), "Keine.")}
${sec("Bits", L("bits").map(x => `<li>${hx(x.name)}: ${x.n} Bits</li>`), "Keine.")}
${sec("Stammgäste und Rückkehrer", L("back").map(x => `<li>${hx(x.name)}${x.text ? " · " + hx(x.text) : ""}</li>`), "Niemand erkannt.")}
<p class="m" style="margin-top:30px">Erstellt von BK TabPad · Made by BlackKrocko</p></body></html>`;
  let dir = path.join(DATA, "Stream-Reports");
  try { const rd = (await obsReq("GetRecordDirectory")).recordDirectory; if (rd && fs.existsSync(rd)) dir = path.join(rd, "Stream-Reports"); } catch (e) {}
  fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `Stream-Report ${stamp}.html`); fs.writeFileSync(f, html);
  cfg.lastReport = f; save(); pcAlert = "Dein Stream-Report ist fertig. Öffne ihn im PC-Fenster unter „Twitch verbinden“."; return f;
}
// Chat am PC (anonym lesend, wie das Chat-Widget)
let irc = null, ircCh = "", ircTimer = null;
function ircStop() { clearTimeout(ircTimer); const w = irc; irc = null; ircCh = ""; if (w) try { w.close(); } catch (e) {} }
function ircStart() {
  const ch = String((cfg.twitch && cfg.twitch.login) || "").toLowerCase(); if (!ch || typeof WebSocket === "undefined" || !twOn()) return;
  if (irc && ircCh === ch) return; ircStop(); ircCh = ch;
  let ws; try { ws = new WebSocket(process.env.BKTP_TW_IRC || "wss://irc-ws.chat.twitch.tv:443"); } catch (e) { return; } irc = ws;
  ws.onopen = () => { ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands"); ws.send("PASS SCHMOOPIIE"); ws.send("NICK justinfan" + (10000 + Math.floor(Math.random() * 80000))); ws.send("JOIN #" + ch); };
  ws.onmessage = ev => String(ev.data).split("\r\n").forEach(l => { if (!l) return; if (l.startsWith("PING")) { try { ws.send("PONG :tmi.twitch.tv"); } catch (e) {} return; } try { ircLine(l); } catch (e) {} });
  ws.onclose = () => { if (irc === ws) { irc = null; const c = ircCh; ircCh = ""; ircTimer = setTimeout(() => { if (twOn()) ircStart(); }, 5000); } };
  ws.onerror = () => {};
}
function ircParse(l) { const tags = {};
  if (l[0] === "@") { const i = l.indexOf(" "); for (const kv of l.slice(1, i).split(";")) { const j = kv.indexOf("="); tags[kv.slice(0, j)] = kv.slice(j + 1).replace(/\\s/g, " ").replace(/\\:/g, ";").replace(/\\\\/g, "\\"); } l = l.slice(i + 1); }
  let prefix = ""; if (l[0] === ":") { const i = l.indexOf(" "); prefix = l.slice(1, i); l = l.slice(i + 1); }
  const i = l.indexOf(" :"), head = i >= 0 ? l.slice(0, i) : l; return { tags, prefix, cmd: head.split(" ")[0], text: i >= 0 ? l.slice(i + 2) : "" }; }
let giftBurst = {};
const recentChat = new Map(); // login -> Anzeigename, die letzten 40 im Chat
function ircLine(l) {
  const m = ircParse(l), t = m.tags;
  if (m.cmd === "PRIVMSG") {
    const login = (m.prefix.split("!")[0] || "").toLowerCase(), name = t["display-name"] || login;
    if (+t.bits > 0) { tevAdd("bits", name, login, t.bits + " Bits"); sessAdd("bits", { name, n: +t.bits }); }
    if (login && login !== ircCh) { hypeMsg(m.text); radarMsg(login, name, t); recentChat.delete(login); recentChat.set(login, name); if (recentChat.size > 40) recentChat.delete(recentChat.keys().next().value); }
  } else if (m.cmd === "USERNOTICE") {
    const id = t["msg-id"], name = t["display-name"] || t.login || "";
    if (id === "sub" || id === "resub") { const mo = +t["msg-param-cumulative-months"] || 1, txt = mo > 1 ? mo + " Monate" : "neuer Sub"; tevAdd("sub", name, t.login, txt); sessAdd("subs", { name, text: txt }); }
    else if (id === "submysterygift") { const n = +t["msg-param-mass-gift-count"] || 1; giftBurst[(t.login || "").toLowerCase()] = { until: Date.now() + 15000, left: n }; tevAdd("gift", name, t.login, "verschenkt " + n + " Subs"); sessAdd("subs", { name, text: "verschenkt " + n + " Subs" }); }
    else if (id === "subgift") { const g = giftBurst[(t.login || "").toLowerCase()]; if (g && g.until > Date.now() && g.left > 0) { g.left--; return; } const r = t["msg-param-recipient-display-name"] || ""; tevAdd("gift", name, t.login, "schenkt " + r + " einen Sub"); sessAdd("subs", { name, text: "schenkt " + r + " einen Sub" }); }
    else if (id === "raid") { const rl = (t["msg-param-login"] || t.login || "").toLowerCase(), rn = t["msg-param-displayName"] || name, v = +t["msg-param-viewerCount"] || 0; tevAdd("raid", rn, rl, "raidet mit " + v + " Zuschauern", { raid: true }); sessAdd("raids", { name: rn, login: rl, viewers: v }); pcAlert = `Raid von ${rn} mit ${v} Zuschauern!`; }
  }
}
// Hype-Detektor: vergleicht das aktuelle Chat-Tempo mit dem normalen Tempo deines Chats
const HYPEW = /\b(LUL|LULW|KEKW|OMEGALUL|POG|POGGERS|PogChamp|W|WW|OMG|LOL|LMAO|GG|HYPE|xD|EZ|CLIP)\b/i;
let hyMsgs = [], hyBase = 0, hyLast = 0, hype = null;
function hypeMsg(text) { hyMsgs.push({ t: Date.now(), w: HYPEW.test(text) || /(.)\1{4,}/.test(text) ? 1.5 : 1 }); }
setInterval(() => {
  const now = Date.now(); hyMsgs = hyMsgs.filter(x => now - x.t < 10000); const rate = hyMsgs.reduce((a, x) => a + x.w, 0), n = hyMsgs.length;
  const set = twSet().hype, k = { niedrig: [4, 14], mittel: [3, 9], hoch: [2, 6] }[set.sens] || [3, 9];
  if (set.on && irc && now - hyLast > 120000 && rate >= Math.max(k[1], k[0] * hyBase + 2) && n >= 4) {
    hyLast = now; hype = { id: ++tevId, t: now, until: now + 30000, n }; tevAdd("hype", "Chat", "", n + " Nachrichten in 10 Sekunden"); sessAdd("hype", { n, id: hype.id });
    if (set.auto) hypeSave(hype.id).catch(() => {});
  } else if (now - hyLast > 30000) hyBase = hyBase * 0.97 + rate * 0.03;
}, 2000);
async function hypeSave(id) { const h = (sess && (sess.hype || []).find(x => x.id === id)); if (h) h.saved = true; hype = null;
  const done = []; try { const r = await ACTIONS["Goldener Moment"]("Hype im Chat"); if (r && r.note) done.push(r.note); } catch (e) {}
  if (twOn()) try { await ACTIONS["Twitch: Clip erstellen"](); done.push("Twitch-Clip"); } catch (e) {}
  return done.join(" + ") || "Nichts gespeichert"; }
// Stammgast- und Rückkehrer-Radar: merkt sich lokal, wer wann im Chat war
const CHF = path.join(DATA, "stammgaeste.json"); let chatters = {}; try { chatters = JSON.parse(fs.readFileSync(CHF, "utf8")) || {}; } catch (e) {}
let chDirty = false; setInterval(() => { if (chDirty) { chDirty = false; try { fs.writeFileSync(CHF, JSON.stringify(chatters)); } catch (e) {} } }, 30000);
process.on("exit", () => { if (chDirty) try { fs.writeFileSync(CHF, JSON.stringify(chatters)); } catch (e) {} });
function radarMsg(login, name, t) {
  if (!sess || sess.seen.has(login)) return; sess.seen.add(login);
  const set = twSet().radar, prev = chatters[login], friends = String(set.friends || "").toLowerCase().split(/[\s,;]+/).filter(Boolean).map(x => x.replace(/^@/, ""));
  chatters[login] = { n: name, last: Date.now(), c: (prev ? prev.c : 0) + 1 }; chDirty = true;
  if (Object.keys(chatters).length > 20000) { const old = Object.entries(chatters).sort((a, b) => a[1].last - b[1].last).slice(0, 2000); for (const [k] of old) delete chatters[k]; }
  if (!set.on) return;
  const days = prev ? Math.floor((Date.now() - prev.last) / 86400000) : null, ago = days == null ? "zum ersten Mal hier" : days < 1 ? "war zuletzt heute da" : days === 1 ? "war gestern zuletzt da" : "war zuletzt vor " + days + " Tagen da";
  const friend = friends.includes(login), regular = prev && prev.c >= Math.max(1, +set.min || 3);
  if (friend || regular) { const txt = (friend ? "Freund · " : "Stammgast · ") + ago + (prev ? " · " + (prev.c + 1) + ". Stream" : ""); tevAdd("back", name, login, txt); sessAdd("back", { name, text: txt }); }
}
// Spoiler-Schild über die blockierten Begriffe von Twitch
if (!cfg.spoiler) cfg.spoiler = { on: false, ids: [] };
ACTIONS["Twitch: Spoiler-Schild an/aus"] = async v => {
  const q = "/moderation/blocked_terms?" + twBM();
  if (cfg.spoiler.on) { for (const id of cfg.spoiler.ids || []) try { await tw("DELETE", q + "&id=" + encodeURIComponent(id)); } catch (e) {} cfg.spoiler = { on: false, ids: [] }; save();
    tw("POST", "/chat/messages", { broadcaster_id: cfg.twitch.userId, sender_id: cfg.twitch.userId, message: "🛡 Spoiler-Schild ist aus. Danke fürs Mitmachen!" }).catch(() => {}); return { note: "Spoiler-Schild aus" }; }
  const terms = [...new Set(String(v || "").split(/[,;\n]+/).map(x => x.trim()).filter(x => x.length >= 2 && x.length <= 500))].slice(0, 20);
  if (!terms.length) throw new Error("Trage bei der Taste die Spoiler-Begriffe ein, getrennt durch Komma.");
  const have = new Set(); try { let cur = ""; for (let i = 0; i < 10; i++) { const j = await tw("GET", q + "&first=100" + (cur ? "&after=" + cur : "")); for (const x of j.data || []) have.add(String(x.text).toLowerCase()); cur = j.pagination && j.pagination.cursor; if (!cur) break; } } catch (e) {}
  const ids = []; for (const term of terms) { if (have.has(term.toLowerCase())) continue; const j = await tw("POST", q, { text: term }); if (j.data && j.data[0]) ids.push(j.data[0].id); }
  cfg.spoiler = { on: true, ids }; save();
  tw("POST", "/chat/messages", { broadcaster_id: cfg.twitch.userId, sender_id: cfg.twitch.userId, message: "🛡 Spoiler-Schild ist an. Bitte gerade keine Story-Spoiler, danke!" }).catch(() => {});
  return { note: "Spoiler-Schild an (" + terms.length + " Begriffe)" };
};
// Raid starten mit Ampel
async function raidInfo(login) {
  const u = await twUser(login), [st, cs] = await Promise.all([tw("GET", "/streams?user_id=" + u.id), tw("GET", "/chat/settings?broadcaster_id=" + u.id).catch(() => null)]);
  const s0 = st.data && st.data[0], c = (cs && cs.data && cs.data[0]) || {}, modes = [];
  if (c.subscriber_mode) modes.push("Nur Abonnenten"); if (c.follower_mode) modes.push("Nur Follower" + (c.follower_mode_duration ? " (ab " + c.follower_mode_duration + " Min.)" : "")); if (c.emote_mode) modes.push("Nur Emotes"); if (c.slow_mode) modes.push("Langsamer Modus");
  const up = s0 ? Math.floor((Date.now() - new Date(s0.started_at).getTime()) / 60000) : 0;
  const color = !s0 ? "r" : (c.subscriber_mode || c.follower_mode || c.emote_mode) ? "y" : "g";
  return { login: u.login, name: u.display_name, live: !!s0, viewers: s0 ? s0.viewer_count : 0, game: s0 ? s0.game_name : "", up, modes, color };
}
const raidCol = {}; let raidAt = 0;
async function raidCheckAll() { if (!twOn() || Date.now() - raidAt < 85000) return; raidAt = Date.now(); const ls = new Set();
  for (const pg of (cfg.deck && cfg.deck.pages) || []) for (const c of Object.values(pg.cells || {})) if (c && c.action === "Twitch: Raid starten" && c.value) ls.add(String(c.value).trim().replace(/^@/, "").toLowerCase());
  for (const l of [...ls].slice(0, 8)) try { raidCol[l] = (await raidInfo(l)).color; } catch (e) {} }
ACTIONS["Twitch: Raid starten"] = async v => { const u = await twUser(v); await tw("POST", "/raids?from_broadcaster_id=" + cfg.twitch.userId + "&to_broadcaster_id=" + u.id); return { note: "Raid zu " + u.display_name + " startet. Twitch zählt jetzt herunter." }; };
ACTIONS["Twitch: Raid abbrechen"] = async () => { await tw("DELETE", "/raids?broadcaster_id=" + cfg.twitch.userId); return { note: "Raid abgebrochen" }; };

// ---- Schutzmodus gegen Hass-Raids ----
let twShield = false;
const shieldSet = on => tw("PUT", "/moderation/shield_mode?" + twBM(), { is_active: on }).then(j => { twShield = !!(j.data && j.data[0] && j.data[0].is_active); return twShield; });
ACTIONS["Twitch: Schutzmodus an/aus"] = async () => { let cur = twShield; try { const j = await tw("GET", "/moderation/shield_mode?" + twBM()); cur = !!(j.data && j.data[0] && j.data[0].is_active); } catch (e) {} const on = await shieldSet(!cur); return { note: "Schutzmodus " + (on ? "an" : "aus") }; };
ACTIONS["Twitch: Schutzmodus einschalten"] = async () => { await shieldSet(true); return { note: "Schutzmodus an" }; };
// ---- Werbe-Timer ----
let twAds = null, adWarned = 0;
ACTIONS["Twitch: Werbung verschieben"] = async () => { const j = await tw("POST", "/channels/ads/schedule/snooze?" + twB()), d = j.data && j.data[0]; if (d) twAds = Object.assign({}, twAds, d, { at: Date.now() }); return { note: "Werbung um 5 Minuten verschoben" + (d ? " · noch " + d.snooze_count + "× möglich" : "") }; };
async function twExtraPoll() { if (!twOn()) return;
  try { const j = await tw("GET", "/channels/ads?" + twB()), d = j.data && j.data[0]; twAds = d ? Object.assign({ at: Date.now() }, d) : null;
    if (twAds && twAds.next_ad_at) { const left = twAds.next_ad_at * 1000 - Date.now(); if (left > 0 && left < 65000 && adWarned !== twAds.next_ad_at) { adWarned = twAds.next_ad_at; tevAdd("ad", "Werbung", "", "startet in etwa einer Minute"); } } } catch (e) { twAds = null; }
  try { const j = await tw("GET", "/moderation/shield_mode?" + twBM()); twShield = !!(j.data && j.data[0] && j.data[0].is_active); } catch (e) {} }
setInterval(twExtraPoll, 20000); setTimeout(twExtraPoll, 5000);
// ---- Kanalpunkte-Warteschlange: nur Belohnungen, die BK TabPad selbst angelegt hat ----
if (!cfg.rewards) cfg.rewards = {}; // id -> { title, cost, mode: "queue"|"auto", link: { p, k } | null }
const rq = new Map(); let rqBusy = false;
const runnable = c => c && c.action && (/Panik-Taste/.test(c.action) || (ACTIONS[c.action] && !TABACT.has(c.action)));
function deckKeys() { const o = []; for (const pg of modSrc().pages || []) for (const [k, c] of Object.entries(pg.cells || {})) if (runnable(c) && !/^Kanalpunkte:|^Mods:/.test(c.action)) o.push({ p: pg.name, k, label: c.label || c.action, action: c.action }); return o; }
async function runLinked(link) { if (!link) return ""; const pg = (modSrc().pages || []).find(x => x.name === link.p), c = pg && pg.cells && pg.cells[link.k];
  if (!runnable(c)) throw new Error("Die verknüpfte Taste gibt es nicht mehr. Wähle im PC-Fenster eine neue.");
  dangerCheck(c.action, c.value, c.steps, false, false);
  if (/Panik-Taste/.test(c.action)) await ACTIONS["Panik-Taste"](c.steps || []); else if (c.action === "OBS: Szene wechseln" && c.tr) await sceneWithTr(c.value, c.tr); else await ACTIONS[c.action](c.value || "");
  pollObs().catch(() => {}); return c.label || c.action; }
const rdUrl = (rid, ids) => "/channel_points/custom_rewards/redemptions?" + twB() + "&reward_id=" + encodeURIComponent(rid) + ids.map(i => "&id=" + encodeURIComponent(i)).join("");
async function rqDone(id, ok, who) { const r = rq.get(id); if (!r) throw new Error("Diese Einlösung ist schon erledigt.");
  rq.delete(id); let note = "";
  if (ok) { try { note = await runLinked(cfg.rewards[r.rid] && cfg.rewards[r.rid].link); } catch (e) { rq.set(id, r); throw e; } }
  await tw("PATCH", rdUrl(r.rid, [id]), { status: ok ? "FULFILLED" : "CANCELED" }).catch(e => { if (!/UNFULFILLED|not found/i.test(e.message)) throw e; });
  return ok ? "„" + r.title + "“ für " + r.user + " ausgelöst" + (note ? " (" + note + ")" : "") : "Punkte an " + r.user + " zurückgegeben"; }
async function rqPoll() { if (!twOn() || rqBusy) return; const ids = Object.keys(cfg.rewards); if (!ids.length) { rq.clear(); return; } rqBusy = true;
  try { const seen = new Set();
    for (const rid of ids) { let j; try { j = await tw("GET", "/channel_points/custom_rewards/redemptions?" + twB() + "&reward_id=" + rid + "&status=UNFULFILLED&first=50&sort=OLDEST"); } catch (e) { if (/403|404|nicht gefunden|not found/i.test(e.message)) continue; throw e; }
      for (const d of j.data || []) { seen.add(d.id); if (rq.has(d.id)) continue;
        const it = { id: d.id, rid, title: (d.reward && d.reward.title) || (cfg.rewards[rid] || {}).title || "Belohnung", user: d.user_name || d.user_login, input: d.user_input || "", t: Date.parse(d.redeemed_at) || Date.now() };
        rq.set(d.id, it); tevAdd("cp", it.user, d.user_login, "löst „" + it.title + "“ ein" + (it.input ? ": " + it.input : ""));
        if ((cfg.rewards[rid] || {}).mode === "auto") rqDone(d.id, true).catch(e => { pcAlert = "Kanalpunkte: " + e.message; }); } }
    for (const k of [...rq.keys()]) if (!seen.has(k)) rq.delete(k);
  } catch (e) {} finally { rqBusy = false; } }
setInterval(rqPoll, 7000);
ACTIONS["Kanalpunkte: Belohnungen pausieren an/aus"] = async () => { const ids = Object.keys(cfg.rewards); if (!ids.length) throw new Error("Lege zuerst im PC-Fenster eine Belohnung an.");
  const p = !cfg.rewardsPaused; for (const id of ids) await tw("PATCH", "/channel_points/custom_rewards?" + twB() + "&id=" + id, { is_paused: p }); cfg.rewardsPaused = p; save(); return { note: p ? "Belohnungen pausiert" : "Belohnungen wieder aktiv" }; };
ACTIONS["Kanalpunkte: Nächste auslösen"] = async () => { const f = [...rq.values()].sort((a, b) => a.t - b.t)[0]; if (!f) throw new Error("Die Warteschlange ist leer."); return { note: await rqDone(f.id, true) }; };
ACTIONS["Mods: Alle trennen (Not-Aus)"] = async () => { cfg.modOn = false; save(); modEndAll("ended"); modLog.push({ t: Date.now(), name: "Du", text: "Not-Aus: alle Mods getrennt" }); };
ACTIONS["Panik-Taste"] = async (steps, inBg) => {
  if (!Array.isArray(steps) || !steps.length) throw new Error("Diese Panik-Taste hat noch keine Schritte");
  const bad = [];
  if (!inBg && steps.some(x => x && x.a === "Warten (Sekunden)")) { // läuft im Hintergrund, damit das Tablet nicht wartet
    const bg = ACTIONS["Panik-Taste"]; setImmediate(() => bg(steps.map(x => x.a === "Warten (Sekunden)" ? x : x), true).catch(e => { pcAlert = "Panik-Taste: " + e.message; })); return;
  }
  for (const [i, st] of steps.slice(0, 12).entries()) {
    try {
      if (!st || !ACTIONS[st.a] || st.a === "Panik-Taste") throw new Error("Unbekannte Aktion");
      await ACTIONS[st.a](String(st.v || ""));
    } catch (e) { bad.push(`Schritt ${i + 1}: ${e.code === 600 ? "„" + (st && st.v) + "“ nicht in OBS gefunden" : e.message}`); }
  }
  if (bad.length) throw new Error(`${bad.length} von ${Math.min(steps.length, 12)} Schritten fehlgeschlagen. ${bad.join(" · ")}`);
};

// ---- OBS-Status (wird alle paar Sekunden geprüft) ----
let obsUp = false, obsLive = null, obsRec = null, obsAt = 0;
const smOn = () => cfg.streamer !== false && obsUp; // Streamer-Modus: Links und Codes verdecken, solange OBS läuft
let extra = { scene: null, vcam: false, replay: false, studio: false, vols: {}, health: null }, audioNames = [], audioAt = 0, lastBytes = null;
const tryReq = (t, d) => obsReq(t, d).catch(() => null);
async function pollObs() {
  try {
    await obsReq("GetVersion"); obsUp = true;
    const [a, b, sc, vc, rp, sm, stt] = await Promise.all([tryReq("GetStreamStatus"), tryReq("GetRecordStatus"), tryReq("GetCurrentProgramScene"), tryReq("GetVirtualCamStatus"), tryReq("GetReplayBufferStatus"), tryReq("GetStudioModeEnabled"), tryReq("GetStats")]);
    if (a && b) { obsLive = { active: !!a.outputActive, ms: a.outputDuration || 0 }; obsRec = { active: !!b.outputActive, ms: b.outputDuration || 0 }; obsAt = Date.now(); }
    let kbps = null;
    if (a && a.outputActive) { if (lastBytes && a.outputBytes >= lastBytes.b && Date.now() > lastBytes.t) kbps = Math.round((a.outputBytes - lastBytes.b) * 8 / (Date.now() - lastBytes.t)); lastBytes = { b: a.outputBytes, t: Date.now() }; } else lastBytes = null;
    extra.scene = sc ? sc.currentProgramSceneName : null; extra.vcam = !!(vc && vc.outputActive); extra.replay = !!(rp && rp.outputActive); extra.studio = !!(sm && sm.studioModeEnabled);
    extra.health = { cpu: stt ? Math.round(stt.cpuUsage * 10) / 10 : null, fps: stt ? Math.round(stt.activeFps * 10) / 10 : null, kbps, drop: a ? a.outputSkippedFrames || 0 : 0, total: a ? a.outputTotalFrames || 0 : 0, cong: a ? Math.round((a.outputCongestion || 0) * 100) : 0, live: !!(a && a.outputActive) };
    if (Date.now() - audioAt > 30000) { audioAt = Date.now(); try { const ins = (await obsReq("GetInputList")).inputs.map(x => x.inputName); let sp = {}; try { sp = await obsReq("GetSpecialInputs"); } catch (e) {} const nm = [...new Set([...Object.values(sp).filter(v => typeof v === "string" && v), ...ins])]; const ok = await Promise.all(nm.map(n => obsReq("GetInputMute", { inputName: n }).then(() => true, () => false))); audioNames = nm.filter((n, k) => ok[k]); } catch (e) {} }
    await Promise.all(audioNames.map(async n => { const m = await tryReq("GetInputMute", { inputName: n }), v = await tryReq("GetInputVolume", { inputName: n }); if (m) muted[n] = !!m.inputMuted; if (v) extra.vols[n] = dbToPc(v.inputVolumeDb); }));
  } catch (e) { obsUp = false; obsLive = null; obsRec = null; extra.health = null; }
}
let battAlerted = false, pcAlert = null;
const aged = o => o && { active: o.active, ms: o.ms + (o.active ? Date.now() - obsAt : 0) };
setInterval(pollObs, 3000); pollObs();

// Update-Hinweis: fragt nur bei GitHub nach, ob es eine neuere Version gibt. Lädt NIE etwas herunter.
const UPD_REPO = "BlackKrocko/bk-tabpad"; // PLATZHALTER: hier den echten GitHub-Namen eintragen (Besitzer/Repository)
const UPD_API = process.env.BKTP_UPD_API || "https://api.github.com";
let upd = null;
const verGt = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
async function updCheck() {
  try {
    const r = await fetch(`${UPD_API}/repos/${UPD_REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "BKTabPad/" + VERSION }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return;
    const j = await r.json(), v = String(j.tag_name || "").trim().replace(/^v/i, "");
    if (!/^\d{1,4}(\.\d{1,4}){0,3}$/.test(v) || !verGt(v, VERSION)) { upd = null; return; }
    const t = String(j.name || "") + " " + String(j.tag_name || "");
    const kind = /sicherheit/i.test(t) ? "sicherheit" : /komfort/i.test(t) ? "komfort" : "neu";
    const notes = String(j.body || "").replace(/\r/g, "").split("\n").filter(x => !/^\s*#/.test(x)).map(x => x.replace(/<[^>]*>/g, "").replace(/^[#>*\-+\s\d.)]+/, "").replace(/[*_`]/g, "").trim()).filter(Boolean).slice(0, 6).map(x => x.slice(0, 160));
    upd = { v, kind, notes, url: `https://github.com/${UPD_REPO}/releases/latest` }; // feste Adresse, nie ein Link aus der Antwort
  } catch (e) {}
}
setTimeout(updCheck, 8000); setInterval(updCheck, 6 * 3600 * 1000);

// ---- HTTP ----
const HTML = "text/html; charset=utf-8";
const local = r => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(r.socket.remoteAddress);
const body = (r, max = 3e6) => new Promise(res => { let b = ""; r.on("data", c => { b += c; if (b.length > max) r.destroy(); }); r.on("end", () => res(b)); });
const send = (s, code, data, type = "application/json; charset=utf-8") => {
  s.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  s.end(typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data));
};
const page = f => fs.readFileSync(path.join(__dirname, "public", f));
let UIV = ""; try { UIV = crypto.createHash("sha1").update(page("index.html")).digest("hex").slice(0, 10); } catch (e) {} // Fingerabdruck der Oberfläche: ändert er sich, laden die Tablets neu

// ---- Fernzugriff: zweiter Eingang nur für den Tunnel. Was hier ankommt, gilt nie als "am PC". ----
const EXTPORT = 8766;
let tun = { state: "off", url: "", err: "" }, tunProc = null;
const tunBase = () => tun.state === "on" ? tun.url.replace(/\/+$/, "") : "";
function tunStop() { if (tunProc) { try { tunProc.kill(); } catch (e) {} tunProc = null; } tun = { state: "off", url: "", err: "" }; }
function tunStart() {
  tunStop();
  const t = cfg.tunnel || {};
  if (t.mode === "custom") { const m = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[^\s?#]*)?$/.exec(String(t.customUrl || "")); tun = m ? { state: "on", url: t.customUrl, err: "" } : { state: "error", url: "", err: "Die Adresse muss mit https:// beginnen." }; return; }
  const exe = process.env.BKTP_CFD || [path.join(__dirname, "cloudflared.exe"), path.join(DATA, "cloudflared.exe")].find(f => fs.existsSync(f));
  if (!exe) { tun = { state: "error", url: "", err: "cloudflared.exe fehlt. Bitte BK TabPad neu bauen und installieren." }; return; }
  tun = { state: "starting", url: "", err: "" };
  const cp = require("child_process").spawn(exe, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${EXTPORT}`], { windowsHide: true });
  tunProc = cp;
  const on = d => { const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(d)); if (m && tunProc === cp && tun.state === "starting") tun = { state: "on", url: m[0], err: "" }; };
  cp.stdout.on("data", on); cp.stderr.on("data", on);
  cp.on("error", e => { if (tunProc === cp) { tunProc = null; tun = { state: "error", url: "", err: "Tunnel konnte nicht starten: " + e.message }; } });
  cp.on("exit", () => { if (tunProc === cp) { tunProc = null; tun = { state: "error", url: "", err: "Der Tunnel wurde beendet. Prüfe die Internetverbindung und schalte ihn neu ein." }; } });
  setTimeout(() => { if (tunProc === cp && tun.state === "starting") { tunStop(); tun = { state: "error", url: "", err: "Der Tunnel hat keine Adresse bekommen. Prüfe die Internetverbindung." }; } }, 45000);
}
process.on("exit", () => { if (tunProc) try { tunProc.kill(); } catch (e) {} });
["SIGINT", "SIGTERM"].forEach(sg => process.on(sg, () => process.exit(0)));

const handle = ext => async (q, s) => {
  try {
    // Schutz gegen DNS-Rebinding und fremde Webseiten (CSRF): nur bekannte Adressen, nur Anfragen von der eigenen Seite
    const host = String(q.headers.host || "").toLowerCase(), hn = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
    if (!ext && !(hn === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(hn) || /^[0-9a-f:]+$/.test(hn))) return send(s, 403, "Ungültige Adresse.", "text/plain; charset=utf-8");
    const org = q.headers.origin;
    if (org !== undefined) { let oh = ""; try { oh = new URL(org).host.toLowerCase(); } catch (e) {} let th = ""; if (ext && tunBase()) try { th = new URL(tunBase()).host.toLowerCase(); } catch (e) {} if (oh !== host && !(ext && th && oh === th)) return send(s, 403, "Anfrage von fremder Seite abgelehnt.", "text/plain; charset=utf-8"); }
    if (!ext && q.method !== "GET" && q.method !== "HEAD" && q.headers["sec-fetch-site"] && !/^(same-origin|none)$/.test(q.headers["sec-fetch-site"])) return send(s, 403, "Anfrage von fremder Seite abgelehnt.", "text/plain; charset=utf-8");
    const u = new URL(q.url, "http://x"), p = u.pathname, L = !ext && local(q), post = q.method === "POST";
    if (ext && tun.state !== "on") return send(s, 403, "Fernzugriff ist aus.", "text/plain; charset=utf-8");
    if (ext && u.searchParams.get("t") === cfg.token && !(cfg.tunnel && cfg.tunnel.owner === true)) return send(s, 403, "Dein eigenes Deck ist von außen nicht freigegeben.", "text/plain; charset=utf-8");
    const tk = u.searchParams.get("t"), ml = modLink(tk), mod = !L && tk !== cfg.token && cfg.modOn === true && !!ml, ip = ext ? (cfg.tunnel && cfg.tunnel.mode === "custom" ? "extern" : String(q.headers["cf-connecting-ip"] || "extern")) : (q.socket.remoteAddress || ""); // nur dem Cloudflare-Kopf vertrauen
    if (!L && tk !== cfg.token && !ml && ipBlocked(ip)) return send(s, 429, "Zu viele Fehlversuche. Bitte später erneut versuchen.", "text/plain; charset=utf-8");
    if (!L && tk !== cfg.token && !mod) {
      if (ext && !ml && extBlocked()) return send(s, 429, "Zu viele Fehlversuche. Bitte später erneut versuchen.", "text/plain; charset=utf-8");
      if (!ml) { ipFail(ip); if (ext) extFail(); }
      return send(s, 403, "Nicht verbunden. Bitte den Link oder QR-Code vom PC-Programm verwenden.", "text/plain; charset=utf-8"); }
    if (mod && !(MODOK.has(p) || p.startsWith("/img/") || p.startsWith("/icons/")))
      return send(s, 403, { ok: false, error: "Für Mods nicht erlaubt." });
    const dev = mod && /^[a-z0-9]{10,40}$/.test(u.searchParams.get("d") || "") ? u.searchParams.get("d") : "", ms0 = dev ? modSess.get(dev) : null, ms = ms0 && ms0.link === ml.id ? ms0 : null;
    if (!L && !mod && p === "/api/status") tabSeen++;
    const meKey = !L && !mod ? String(ip).replace(/^::ffff:/, "") + "|" + uaShort(q) : "";
    if (meKey && p === "/api/status") ownSeen.set(meKey, { ua: uaShort(q), ip: String(ip).replace(/^::ffff:/, ""), ext, seen: Date.now() });
    if (ms && ms.state === "ok") ms.seen = Date.now();
    if (p === "/manifest.json") return send(s, 200, JSON.stringify({ name: "BK TabPad", short_name: "BK TabPad", start_url: "/?t=" + encodeURIComponent(tk || ""), scope: "/", display: "standalone", orientation: "any", background_color: "#101214", theme_color: "#101214", icons: [{ src: "/img/icon.png", sizes: "256x256", type: "image/png", purpose: "any" }] }), "application/manifest+json");
    if (p === "/api/me") return send(s, 200, mod ? { ext, inbox: ms && ms.state === "ok" ? (ms.inbox || []) : [], quick: quick().mod, msg: cfg.modMsg !== false, role: "mod", fixed: ml.name, needCode: !!(ms && ms.state === "pending" && ms.code), state: ms ? ms.state : "none", name: ms ? ms.name : "" } : { role: "owner" });
    if (mod && p === "/api/modreq" && post) {
      if (!dev) return send(s, 200, { ok: false, error: "Gerät nicht erkannt. Bitte Seite neu laden." });
      if (tooFast("req:" + ip, 5, 60000)) return send(s, 200, { ok: false, error: "Zu viele Anfragen. Bitte kurz warten." });
      if (ipBlocked(ip) && !(ms && ms.state === "ok")) return send(s, 200, { ok: false, error: "Zu viele Fehlversuche. Bitte später erneut versuchen." });
      if (ms && ms.state === "ok") return send(s, 200, { ok: true, state: "ok" });
      const b = JSON.parse(await body(q, 2000));
      if (b.code !== undefined) { // Kopplungscode vom Streamer eingeben
        if (!ms || ms.state !== "pending" || !ms.code) return send(s, 200, { ok: false, state: ms ? ms.state : "none", error: "Es läuft gerade keine Kopplung. Bitte neu anfragen." });
        if (String(b.code).replace(/\D/g, "") === ms.code) { ms.state = "ok"; ms.code = null; ms.at = Date.now(); cfg.modTrust[dev] = { link: ml.id, name: ms.name, ua: ms.ua, at: Date.now() }; save(); logMod(dev, "Gerät mit Code gekoppelt und freigegeben"); return send(s, 200, { ok: true, state: "ok" }); }
        ms.tries = (ms.tries || 0) + 1; ipFail(ip);
        if (linkFail(ml)) { ms.state = "denied"; ms.code = null; ms.at = Date.now(); return send(s, 200, { ok: false, state: "denied", error: "Dieser Link wurde aus Sicherheitsgründen gesperrt. Bitte den Streamer um einen neuen." }); }
        if (ms.tries >= 5) { ms.state = "denied"; ms.code = null; ms.at = Date.now(); logMod(dev, "5× falscher Code, Anfrage abgelehnt"); pcAlert = `Achtung: Für „${ms.name}“ wurde 5× ein falscher Code eingegeben. Die Anfrage wurde abgelehnt.`; return send(s, 200, { ok: false, state: "denied", error: "Zu oft falsch. Die Anfrage wurde abgelehnt." }); }
        return send(s, 200, { ok: false, state: "pending", error: "Der Code stimmt nicht. Noch " + (5 - ms.tries) + " Versuche." }); }
      if (ms && ms.state === "denied" && Date.now() - ms.at < 600000) return send(s, 200, { ok: false, state: "denied", error: "Die Anfrage wurde abgelehnt." });
      if (!ms && modSess.size >= 20) { for (const [k, m] of modSess) if (m.state !== "ok") { modSess.delete(k); break; } }
      if (!ms && modSess.size >= 20) return send(s, 200, { ok: false, error: "Zu viele Geräte." });
      if ([...modSess.values()].filter(m => m.state === "pending").length >= 5 && !(ms && ms.state === "pending")) return send(s, 200, { ok: false, error: "Es warten schon zu viele Anfragen." });
      if ([...modSess.values()].filter(m => m.state === "pending" && m.link === ml.id).length >= 2 && !(ms && ms.state === "pending")) return send(s, 200, { ok: false, error: "Mit diesem Link wartet schon eine Anfrage. Bitte kurz warten." });
      const name = ml.name || String(b.name || "").replace(/[^A-Za-z0-9ÄÖÜäöüß _.-]+/g, "").trim().slice(0, 20) || "Mod";
      const ua = /iPhone|iPad/.test(q.headers["user-agent"] || "") ? "iPhone/iPad" : /Android/.test(q.headers["user-agent"] || "") ? "Android" : /Windows/.test(q.headers["user-agent"] || "") ? "Windows-PC" : "Gerät";
      const known = cfg.modTrust[dev] && cfg.modTrust[dev].link === ml.id, code = known ? null : String(crypto.randomInt(100000, 1000000));
      modSess.set(dev, { name, link: ml.id, state: "pending", ua, at: Date.now(), code, tries: 0 });
      pcAlert = known ? `Mod „${name}“ (${ua}, bekanntes Gerät) bittet um Freigabe. Erlaube oder lehne am Tablet ab.` : (smOn() ? `Neues Gerät: „${name}“ (${ua}) möchte sich koppeln. Den Kopplungscode siehst du am Tablet (Streamer-Modus: hier verdeckt).` : `Neues Gerät: „${name}“ (${ua}) möchte sich koppeln. Kopplungscode: ${code}. Gib ihn nur deinem Mod, am besten per Sprache oder Privatnachricht.`);
      return send(s, 200, { ok: true, state: "pending" });
    }
    if (mod && !MODPRE.has(p) && !p.startsWith("/img/") && !(ms && ms.state === "ok"))
      return send(s, 403, { ok: false, state: ms ? ms.state : "none", error: "Keine Freigabe." });
    if (p === "/api/board" && post) {
      if (mod && !granted(ms, "Live-Tafel öffnen")) return send(s, 403, { ok: false });
      const m = JSON.parse(await body(q, 200000));
      if (mod && m.op === "hide" && ms.grants) for (const c of modCells("Live-Tafel öffnen")) delete ms.grants[cellKey(c)]; // nach dem Schließen neu fragen
      board.last = Date.now();
      if (m.op === "show") { board.pin = false; if (!board.vis) { board.vis = true; boardSend({ op: "vis", on: true }); } }
      else if (m.op === "hide") { board.pin = false; board.vis = false; boardSend({ op: "vis", on: false }); }
      else if (m.op === "keep") { board.pin = true; board.vis = true; boardSend({ op: "vis", on: true }); }
      else if (m.op === "clear") { board.strokes = []; boardSend({ op: "clear" }); }
      else if (m.op === "undo") { board.strokes.pop(); boardSend({ op: "undo" }); }
      else if (m.op === "pts" && Array.isArray(m.pts)) {
        const pts = m.pts.slice(0, 500).map(a => [Math.min(1, Math.max(0, +a[0] || 0)), Math.min(1, Math.max(0, +a[1] || 0))]), id = String(m.id).slice(0, 24);
        let st = board.strokes.find(x => x.id === id);
        if (!st) { if (board.strokes.length >= 600) board.strokes.shift(); st = { id, c: /^#[0-9a-f]{6}$/i.test(m.c) ? m.c : "#ffffff", w: Math.min(0.08, Math.max(0.001, +m.w || 0.005)), er: !!m.er, pts: [] }; board.strokes.push(st); }
        if (st.pts.length < 6000) { st.pts.push(...pts); boardSend({ op: "pts", id, c: st.c, w: st.w, er: st.er, pts }); }
      }
      return send(s, 200, { ok: true });
    }
    if (p === "/api/prompter") {
      if (post) { if (mod && !granted(ms, "Teleprompter öffnen")) return send(s, 403, { ok: false });
        const b = JSON.parse(await body(q, 60000)); cfg.prompter = { text: String(b.text || "").slice(0, 20000), rev: ((cfg.prompter && cfg.prompter.rev) || 0) + 1 }; save(); if (mod) { logMod(dev, "Teleprompter-Text geändert"); if (ms.grants) for (const c of modCells("Teleprompter öffnen")) delete ms.grants[cellKey(c)]; } }
      if (mod && !hasKey(mod, "Teleprompter öffnen")) return send(s, 403, { ok: false });
      return send(s, 200, Object.assign({ ok: true, text: "", rev: 0 }, cfg.prompter));
    }
    if (mod && p === "/api/modmsg" && post) {
      const mb = JSON.parse(await body(q, 4000));
      if (mb.ack !== undefined) { ms.inbox = (ms.inbox || []).filter(x => x.id !== +mb.ack); return send(s, 200, { ok: true }); }
      if (cfg.modMsg === false) return send(s, 200, { ok: false, error: "Nachrichten sind gerade abgeschaltet." });
      if (tooFast("m:" + dev, 3, 20000)) return send(s, 200, { ok: false, error: "Zu viele Nachrichten. Bitte kurz warten." });
      const text = String(mb.text || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 120);
      if (!text) return send(s, 200, { ok: false, error: "Die Nachricht ist leer." });
      modMsgs.push({ id: ++msgId, t: Date.now(), d: dev, name: ms.name, text }); if (modMsgs.length > 20) modMsgs.shift();
      logMod(dev, "Nachricht: " + text); pcAlert = `Mod ${ms.name}: ${text}`;
      return send(s, 200, { ok: true });
    }
    if (p === "/api/rq" && post) { if (mod && !modHasQueue()) return send(s, 403, { ok: false });
      const b = JSON.parse(await body(q)); try { const note = await rqDone(String(b.id), b.ok === true); if (mod) logMod(dev, "Kanalpunkte: " + note); return send(s, 200, { ok: true, note }); } catch (e) { return send(s, 200, { ok: false, error: e.message }); } }
    if (!mod && p === "/api/hype" && post) { const b = JSON.parse(await body(q)); if (!hype || hype.id !== +b.id) return send(s, 200, { ok: false, error: "Der Hype-Moment ist schon vorbei." }); if (!b.save) { hype = null; return send(s, 200, { ok: true }); } return send(s, 200, { ok: true, note: await hypeSave(+b.id) }); }
    if (p === "/api/chatters") { if (mod && !(hasKey(mod, "Twitch: Timeout") || hasKey(mod, "Twitch: Timeout (10 Minuten)") || hasKey(mod, "Twitch: Shoutout"))) return send(s, 403, { ok: false }); return send(s, 200, [...recentChat.values()].reverse().slice(0, 30)); }
    if (p === "/api/raidcheck") { const ch = String(u.searchParams.get("ch") || "");
      if (mod && !modAllow().keys.has(JSON.stringify(["Twitch: Raid starten", ch]))) return send(s, 403, { ok: false });
      try { return send(s, 200, Object.assign({ ok: true }, await raidInfo(ch))); } catch (e) { return send(s, 200, { ok: false, error: e.message }); } }
    if (!mod && p === "/api/mods") { // vom Tablet (Besitzer-Schlüssel) und am PC // Besitzer: Anfragen und verbundene Mods
      if (post) { const b = JSON.parse(await body(q)), m = modSess.get(String(b.d || ""));
        if (typeof b.msg === "boolean") { cfg.modMsg = b.msg; save(); }
        if (b.act !== undefined) { const i = modActs.findIndex(x => x.id === +b.act); if (i >= 0) { const a = modActs.splice(i, 1)[0], se = modSess.get(a.d); let txt = "✗ Abgelehnt";
          if (a.grant) { if (b.ok === true && Date.now() - a.t <= 60000 && se) { se.grants = se.grants || {}; se.grants[a.grant] = Date.now() + 900000; txt = "✓ Erlaubt. Tippe die Taste jetzt noch einmal."; logMod(a.d, "bestätigt: " + a.label); } else logMod(a.d, "abgelehnt: " + a.label); }
          else if (b.ok === true && Date.now() - a.t <= 60000) { try { if (a.action === "OBS: Szene wechseln" && a.tr) await sceneWithTr(a.value, a.tr); else await ACTIONS[a.action](a.value); txt = "✓ Erlaubt und ausgeführt"; logMod(a.d, "bestätigt: " + a.label); pollObs().catch(() => {}); } catch (e) { txt = "✗ Fehler: " + e.message; } }
          else if (!a.grant) logMod(a.d, "abgelehnt: " + a.label);
          if (se && se.state === "ok") se.inbox = (se.inbox || []).concat({ id: ++msgId, q: a.label, text: txt, t: Date.now() }).slice(-10); } }
        if (b.quick) { cfg.modQuick = { mod: qClean(b.quick.mod, QDEF.mod), own: qClean(b.quick.own, QDEF.own) }; save(); }
        if (b.ack !== undefined) { const i = modMsgs.findIndex(x => x.id === +b.ack); if (b.ack === "all") modMsgs.length = 0; else if (i >= 0) {
          const mm = modMsgs.splice(i, 1)[0], se = modSess.get(mm.d), rp = String(b.reply || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 40);
          if (se && se.state === "ok") { se.inbox = (se.inbox || []).concat({ id: ++msgId, q: mm.text, text: rp, t: Date.now() }).slice(-10); }
          if (rp) { modLog.push({ t: Date.now(), name: "Du", text: `Antwort an ${mm.name}: ${rp}` }); try { fs.appendFileSync(MODLOG, `${new Date().toLocaleString("de-DE")}  Du: Antwort an ${mm.name}: ${rp}\r\n`); } catch (x) {} } } }
        if (b.stop) { cfg.modOn = false; save(); modEndAll("ended"); modLog.push({ t: Date.now(), name: "Du", text: "Not-Aus: alle Mods getrennt" }); }
        else if (m && b.ok === true && m.code && !b.force) { /* neue Geräte koppeln nur mit Code */ }
        else if (m) { if (b.ok === true) { m.code = null; m.state = "ok"; m.at = Date.now(); logMod(String(b.d), "Freigabe erteilt"); } else { logMod(String(b.d), b.kick ? "getrennt" : "abgelehnt"); m.state = b.kick ? "kicked" : "denied"; m.at = Date.now(); if (b.kick) closeStreams(); } } }
      return send(s, 200, { quick: quick(), msg: cfg.modMsg !== false, on: cfg.modOn === true, list: modList().filter(m => m.state === "pending" || m.state === "ok"), log: modLog.slice(-50).reverse() });
    }
    if (p === "/api/meters") {
      let names = []; try { names = JSON.parse(u.searchParams.get("inputs") || "[]").slice(0, 12).map(String); } catch (e) {}
      const fps = Math.min(20, Math.max(2, +u.searchParams.get("fps") || 10));
      q.socket.setTimeout(0);
      s.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
      s.write(": ok\n\n");
      const c = { s, names, every: 1000 / fps, last: 0 };
      meterClients.add(c); updateSubs();
      names.forEach(n => obsReq("GetInputMute", { inputName: n }).then(r => { muted[n] = !!r.inputMuted; }, () => {}));
      q.on("close", () => { meterClients.delete(c); updateSubs(); });
      return;
    }
    if (p === "/api/status") return send(s, 200, { ui: UIV, ads: twAds, shield: twShield, cpp: !!cfg.rewardsPaused, rq: (!mod || modHasQueue()) ? [...rq.values()].sort((a, b) => a.t - b.t).slice(0, 30).map(x => ({ id: x.id, title: x.title, user: x.user, input: x.input, t: x.t, link: !!(cfg.rewards[x.rid] && cfg.rewards[x.rid].link) })) : undefined, tev: mod ? undefined : tev.slice(-15), hype: !mod && hype && hype.until > Date.now() ? { id: hype.id, n: hype.n } : null, spoiler: !!cfg.spoiler.on, raidc: raidCol, tw: twOn() ? (twInfo || { wait: true }) : null, moda: mod ? undefined : modActs.filter(x => Date.now() - x.t <= 60000).map(x => ({ id: x.id, name: x.name, label: x.label })), prv: (cfg.prompter && cfg.prompter.rev) || 0, modr: mod ? undefined : quick().own, modm: mod ? undefined : modMsgs.map(x => ({ id: x.id, name: x.name, text: x.text })), modq: mod ? undefined : modList().filter(m => m.state === "pending"), modn: mod ? undefined : modList().filter(m => m.state === "ok").length, rev: deckRev, ren: renNote, obs: obsUp, version: VERSION, upd: mod ? undefined : upd, who: mod ? undefined : whoList(meKey), sm: mod ? undefined : smOn(), smc: mod ? undefined : cfg.streamer !== false, live: aged(obsLive), rec: aged(obsRec), scene: extra.scene, vcam: extra.vcam, replay: extra.replay, studio: extra.studio, mutes: muted, vols: extra.vols, health: extra.health });
    if (p === "/api/battery" && post) {
      const { level, charging } = JSON.parse(await body(q));
      if (!charging && level <= 30 && !battAlerted) { battAlerted = true; pcAlert = `Tablet-Akku bei ${level} %. Bitte Ladekabel anschließen.`; }
      if (charging || level >= 40) battAlerted = false;
      return send(s, 200, { ok: true });
    }
    if (p.startsWith("/img/")) {
      const n = path.basename(decodeURIComponent(p)), f = path.join(__dirname, "public", "img", n);
      if (!/^[A-Za-z0-9_.-]+\.png$/.test(n) || !fs.existsSync(f)) return send(s, 404, "");
      const st = fs.statSync(f), tag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
      if (q.headers["if-none-match"] === tag) { s.writeHead(304, { ETag: tag, "Cache-Control": "no-cache" }); return s.end(); }
      s.writeHead(200, { "Content-Type": "image/png", ETag: tag, "Cache-Control": "no-cache" });
      return s.end(fs.readFileSync(f));
    }
    if (p === "/api/obs/lists") {
      try {
        const scenes = (await obsReq("GetSceneList")).scenes.map(x => x.sceneName).reverse();
        const inputs = (await obsReq("GetInputList")).inputs.map(x => x.inputName);
        let special = {}; try { special = await obsReq("GetSpecialInputs"); } catch (e) {}
        const names = [...new Set([...Object.values(special).filter(v => typeof v === "string" && v), ...inputs])];
        const ok = await Promise.all(names.map(n => obsReq("GetInputMute", { inputName: n }).then(() => true, () => false)));
        const audio = names.filter((n, i) => ok[i]);
        const sources = [];
        for (const sn of scenes) {
          try { const r = await obsReq("GetSceneItemList", { sceneName: sn }); for (const it of r.sceneItems) sources.push(`${sn}/${it.sourceName}`); } catch (e) {}
        }
        const out = { ok: true, scenes, audio, sources, sounds: fs.readdirSync(SOUNDS), pages: [] };
        try { out.transitions = (await obsReq("GetSceneTransitionList")).transitions.map(x => x.transitionName); } catch (e) {}
        try { out.collections = (await obsReq("GetSceneCollectionList")).sceneCollections; } catch (e) {}
        try { out.profiles = (await obsReq("GetProfileList")).profiles; } catch (e) {}
        try {
          const all = (await obsReq("GetInputList")).inputs;
          out.media = all.filter(x => /ffmpeg_source|vlc_source/.test(x.inputKind)).map(x => x.inputName);
          out.texts = all.filter(x => /text_/.test(x.inputKind)).map(x => x.inputName);
          out.filters = [];
          await Promise.all([...all.map(x => x.inputName), ...scenes].map(async n => { const r = await tryReq("GetSourceFilterList", { sourceName: n }); if (r) r.filters.forEach(f => out.filters.push(`${n}/${f.filterName}`)); }));
        } catch (e) {}
        return send(s, 200, out);
      } catch (e) { return send(s, 200, { ok: false, error: e.message }); }
    }
    if (p === "/api/sounds") return send(s, 200, fs.readdirSync(SOUNDS).sort());
    if (p === "/api/profiles") return send(s, 200, fs.readdirSync(PROF).filter(f => f.endsWith(".json")).map(f => f.slice(0, -5)));
    if (p === "/api/preview") {
      try {
        if (!extra.scene) throw new Error("kein Szenenname");
        const w = Math.min(960, Math.max(160, +u.searchParams.get("w") || 480));
        if (!extra.vs) extra.vs = await obsReq("GetVideoSettings");
        const h = Math.round(w * extra.vs.baseHeight / extra.vs.baseWidth);
        const r = await obsReq("GetSourceScreenshot", { sourceName: extra.scene, imageFormat: "jpg", imageWidth: w, imageHeight: h, imageCompressionQuality: 45 });
        s.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
        return s.end(Buffer.from(r.imageData.split(",")[1], "base64"));
      } catch (e) { return send(s, 503, ""); }
    }
    if (p === "/api/volume" && post) {
      const { inputName, percent } = JSON.parse(await body(q));
      if (mod && !modAllow().vols.has(String(inputName))) return send(s, 200, { ok: false, error: "Für Mods nicht freigegeben." });
      if (mod && tooFast("v:" + dev, 20, 1000)) return send(s, 200, { ok: false, error: "Zu schnell." });
      if (mod && !tooFast("vl:" + dev + inputName, 1, 5000)) logMod(dev, `Lautstärke ${inputName}: ${Math.round(+percent)} %`);
      try { await obsReq("SetInputVolume", { inputName, inputVolumeDb: pcToDb(+percent) }); extra.vols[inputName] = Math.round(+percent); return send(s, 200, { ok: true }); }
      catch (e) { return send(s, 200, { ok: false, error: e.message }); }
    }
    if (p === "/api/version") return send(s, 200, { version: VERSION });
    if (p === "/") return send(s, 200, page("index.html"), HTML);
    if (p === "/api/renamecfg") {
      if (post) { const d = JSON.parse(await body(q)); cfg.ren = { on: d.on !== false }; save(); }
      return send(s, 200, { on: !(cfg.ren && cfg.ren.on === false) });
    }
    if (p === "/api/config") {
      if (mod) { if (post) return send(s, 403, { ok: false }); return send(s, 200, modDeck()); }
      const pn = profName(u.searchParams.get("p"));
      if (post) { cfg.modProf = pn; save(); }
      if (!post) { try { return send(s, 200, pn ? JSON.parse(fs.readFileSync(profFile(pn), "utf8")) : (cfg.deck || {})); } catch (e) { return send(s, 200, {}); } }
      const d = JSON.parse(await body(q));
      if (pn) fs.writeFileSync(profFile(pn), JSON.stringify(d)); else { cfg.deck = d; save(); }
      return send(s, 200, { ok: true });
    }
    if (p === "/api/icons") return send(s, 200, fs.readdirSync(ICONS).filter(f => f.endsWith(".png")).map(f => ({ f, t: fs.statSync(path.join(ICONS, f)).mtimeMs })).sort((a, b) => b.t - a.t).map(x => x.f));
    if (p.startsWith("/icons/")) {
      const f = path.join(ICONS, path.basename(decodeURIComponent(p)));
      if (!fs.existsSync(f)) return send(s, 404, "");
      const st = fs.statSync(f), tag = `"${st.size}-${Math.round(st.mtimeMs)}"`;
      if (q.headers["if-none-match"] === tag) { s.writeHead(304, { ETag: tag, "Cache-Control": "no-cache" }); return s.end(); }
      s.writeHead(200, { "Content-Type": "image/png", ETag: tag, "Cache-Control": "no-cache" });
      return s.end(fs.readFileSync(f));
    }
    if (p === "/api/press" && post) {
      const pb = JSON.parse(await body(q)), { action, value } = pb;
      let tr = typeof pb.tr === "string" ? pb.tr.slice(0, 100) : "";
      if (mod && tr) { tr = ""; for (const pg of modSrc().pages || []) for (const c of Object.values(pg.cells || {})) if (c && c.mod && c.action === action && (c.value || "") === value && c.tr) tr = c.tr; }
      try {
        if (mod && TABACT.has(action)) { const key = JSON.stringify([action, value || ""]), mc = modCell(action, value || "");
          if (!mc || !modAllow().keys.has(key)) throw new Error("Diese Taste ist für Mods nicht freigegeben.");
          if (!mc.modAsk || ((ms.grants || {})[key] || 0) > Date.now()) return send(s, 200, { ok: true, grant: true });
          for (let i = modActs.length - 1; i >= 0; i--) if (Date.now() - modActs[i].t > 60000) modActs.splice(i, 1);
          if (modActs.some(x => x.d === dev && x.grant === key)) return send(s, 200, { ok: true, note: "Die Anfrage läuft schon. Warte auf den Streamer." });
          if (modActs.filter(x => x.d === dev).length >= 3) throw new Error("Es warten schon Anfragen von dir. Bitte kurz Geduld.");
          modActs.push({ id: ++msgId, d: dev, name: ms.name, label: mc.label || action, action, value, grant: key, t: Date.now() }); logMod(dev, "bittet um: " + (mc.label || action));
          pcAlert = `Mod ${ms.name} möchte „${mc.label || action}“ nutzen. Bestätige am Tablet.`;
          return send(s, 200, { ok: true, note: "Wartet auf Bestätigung des Streamers" }); }
        if (mod && action === "OBS: Szene wechseln" && !modCell(action, value || "")) { // Szene nur über einen Countdown erlaubt: gilt dessen Bestätigung
          const cds = modCells("Countdown").filter(c => String(c.value || "").split("|").slice(1).join("|") === value);
          if (cds.length && cds.every(c => c.modAsk && !(((ms.grants || {})[cellKey(c)] || 0) > Date.now()))) throw new Error("Dafür fehlt die Bestätigung des Streamers.");
        }
        if (!ACTIONS[action]) throw new Error("Diese Taste hat keine Aktion");
        dangerCheck(action, value, null, ext, L);
        if (mod && tooFast("p:" + dev, 6, 3000)) throw new Error("Zu schnell. Bitte kurz warten.");
        const modTmo = mod && action === "Twitch: Timeout" && (hasKey(mod, "Twitch: Timeout") || hasKey(mod, "Twitch: Timeout (10 Minuten)"));
        if (mod && !modTmo && (MODNO.has(action) || !modAllow().keys.has(JSON.stringify([action, Array.isArray(value) ? value : (value || "")])))) throw new Error("Diese Taste ist für Mods nicht freigegeben.");
        if (mod) { const mc = modTmo ? (modCells("Twitch: Timeout").concat(modCells("Twitch: Timeout (10 Minuten)")).find(c => c.modAsk) || null) : modCell(action, Array.isArray(value) ? value : (value || ""));
          if (mc && mc.modAsk) { for (let i = modActs.length - 1; i >= 0; i--) if (Date.now() - modActs[i].t > 60000) modActs.splice(i, 1);
            if (modActs.filter(x => x.d === dev).length >= 3) throw new Error("Es warten schon Anfragen von dir. Bitte kurz Geduld.");
            const lbl = (mc.label || action) + (modTmo ? (() => { try { const o = JSON.parse(value); return " für " + String(o.user || "").slice(0, 30) + " (" + Math.min(60, Math.max(1, Math.round(+o.min || 10))) + " Min.)"; } catch (e) { return ""; } })() : "");
            modActs.push({ id: ++msgId, d: dev, name: ms.name, label: lbl, action, value, tr, t: Date.now() }); logMod(dev, "bittet um: " + lbl);
            pcAlert = `Mod ${ms.name} möchte „${lbl}“ auslösen. Bestätige am Tablet.`;
            return send(s, 200, { ok: true, note: "Wartet auf Bestätigung des Streamers" }); } }
        const res = action === "OBS: Szene wechseln" && tr ? await sceneWithTr(value, tr) : await ACTIONS[action](Array.isArray(value) ? value : (value || ""));
        if (mod) logMod(dev, action + (typeof value === "string" && value ? ": " + value : ""));
        if (/^OBS|^Audio|^Laut|^Panik/.test(action)) await sleep(120), await pollObs().catch(() => {}); // Anzeige sofort aktualisieren
        return send(s, 200, { ok: true, note: res && res.note ? res.note : undefined });
      } catch (e) {
        const nf = e.code === 600 ? `Nicht gefunden: „${value}“. Prüfe den Namen in OBS.` : null;
        return send(s, 200, { ok: false, error: nf || e.message });
      }
    }
    if (p === "/api/icon" && post) { // auch vom Tablet erlaubt (mit Schlüssel)
      const { name, data } = JSON.parse(await body(q)), buf = Buffer.from(String(data), "base64");
      if (buf.slice(1, 4).toString() !== "PNG") throw new Error("Kein PNG");
      const base = String(name).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "icon";
      let n = base + ".png", i = 2;
      while (fs.existsSync(path.join(ICONS, n))) n = `${base}-${i++}.png`;
      fs.writeFileSync(path.join(ICONS, n), buf);
      return send(s, 200, { ok: true, name: n });
    }
    if (p === "/api/icon/delete" && post) {
      const { name } = JSON.parse(await body(q)), f = path.join(ICONS, path.basename(String(name)));
      if (fs.existsSync(f)) fs.unlinkSync(f);
      return send(s, 200, { ok: true });
    }
    if (L) { // nur direkt am PC erlaubt
      if (p === "/pc") return send(s, 200, page("pc.html"), HTML);
      if (p === "/api/qr") return send(s, 200, qrSvg(`http://${lanIp()}:${PORT}/?t=${cfg.token}`), "image/svg+xml");
      if (p === "/api/alert") { let m = pcAlert; pcAlert = null; const n = cfg.notify || {}; // Hinweise am PC lassen sich abschalten
        if (m && (n.all === false || (/^Mod /.test(m) && n.mod === false) || (/^Tablet-Akku/.test(m) && n.batt === false) || (/^Panik-Taste/.test(m) && n.err === false))) m = null;
        return send(s, 200, { msg: m }); }
      if (p === "/api/twitch") {
        if (post) { const d = JSON.parse(await body(q));
          if (typeof d.clientId === "string" && !TW_BUILTIN) { cfg.twitch.clientId = d.clientId.trim().slice(0, 60); save(); }
          if (d.logout) { twFlow = null; twOut(""); }
          if (d.login) { twErr = ""; if (!twClient()) return send(s, 200, { ok: false, error: "Trage zuerst die Client-ID ein." });
            let r; try { r = await twPost(TW_ID + "/device", { client_id: twClient(), scopes: TW_SCOPES }); } catch (e) { return send(s, 200, { ok: false, error: "Twitch ist nicht erreichbar. Prüfe die Internetverbindung." }); }
            if (r.status !== 200 || !r.j.device_code) return send(s, 200, { ok: false, error: "Twitch hat die Anfrage abgelehnt" + (r.j.message ? ": " + r.j.message : ". Stimmt die Client-ID?") });
            const f = twFlow = { code: r.j.user_code, url: r.j.verification_uri, dev: r.j.device_code, until: Date.now() + (r.j.expires_in || 1800) * 1000 };
            (async () => { const iv = Math.max(2, r.j.interval || 5) * 1000;
              while (twFlow === f && Date.now() < f.until) { await new Promise(x => setTimeout(x, iv)); if (twFlow !== f) return;
                let t; try { t = await twPost(TW_ID + "/token", { client_id: twClient(), scopes: TW_SCOPES, device_code: f.dev, grant_type: "urn:ietf:params:oauth:grant-type:device_code" }); } catch (e) { continue; }
                if (t.status === 200 && t.j.access_token) { cfg.twitch.access = t.j.access_token; cfg.twitch.refresh = t.j.refresh_token || ""; cfg.twitch.scopes = Array.isArray(t.j.scope) ? t.j.scope : TW_SCOPES.split(" ");
                  try { const u = await fetch(TW_API + "/users", { headers: { Authorization: "Bearer " + cfg.twitch.access, "Client-Id": twClient() } }).then(x => x.json()); const me = u.data && u.data[0]; if (!me) throw 0; cfg.twitch.userId = me.id; cfg.twitch.login = me.login; cfg.twitch.name = me.display_name; save(); twFlow = null; twPoll(); }
                  catch (e) { twFlow = null; twOut("Die Anmeldung hat geklappt, aber Twitch hat dein Konto nicht gemeldet. Bitte noch einmal versuchen."); } return; }
                if (t.status === 400 && /pending/i.test(String(t.j.message))) continue;
                if (t.status === 400) { twFlow = null; twErr = "Der Code ist abgelaufen oder wurde abgelehnt. Bitte neu starten."; return; } }
              if (twFlow === f) { twFlow = null; twErr = "Der Code ist abgelaufen. Bitte neu starten."; } })(); } }
        return send(s, 200, { reauth: twOn() && TW_SCOPES.split(" ").some(x => !(cfg.twitch.scopes || []).includes(x)), set: twSet(), report: !!(cfg.lastReport && fs.existsSync(cfg.lastReport)), irc: !!(irc && irc.readyState === 1), ok: true, builtin: !!TW_BUILTIN, clientId: TW_BUILTIN ? "" : (cfg.twitch.clientId || ""), on: twOn(), name: cfg.twitch.name || "", login: cfg.twitch.login || "", flow: twFlow ? { code: twFlow.code, url: twFlow.url } : null, err: twErr, info: twInfo });
      }
      if (p === "/api/rewards") { const b = post ? JSON.parse(await body(q)) : {};
        try {
          if (b.create) { const c = b.create, title = String(c.title || "").trim().slice(0, 45), cost = Math.round(+c.cost);
            if (!title || !(cost >= 1)) throw new Error("Titel und Kosten fehlen.");
            const j = await tw("POST", "/channel_points/custom_rewards?" + twB(), { title, cost, prompt: String(c.prompt || "").slice(0, 200), is_user_input_required: !!c.input, should_redemptions_skip_request_queue: false });
            const d = j.data && j.data[0]; if (d) { cfg.rewards[d.id] = { title: d.title, cost: d.cost, mode: c.mode === "auto" ? "auto" : "queue", link: c.link && c.link.p ? { p: String(c.link.p), k: String(c.link.k) } : null }; save(); } }
          if (b.update && cfg.rewards[b.update.id]) { const r = cfg.rewards[b.update.id]; if (b.update.mode) r.mode = b.update.mode === "auto" ? "auto" : "queue"; if ("link" in b.update) r.link = b.update.link && b.update.link.p ? { p: String(b.update.link.p), k: String(b.update.link.k) } : null; save(); }
          if (b.del && cfg.rewards[b.del]) { await tw("DELETE", "/channel_points/custom_rewards?" + twB() + "&id=" + encodeURIComponent(b.del)).catch(e => { if (!/not found|404/i.test(e.message)) throw e; }); delete cfg.rewards[b.del]; save(); }
          if (b.sync && twOn()) { const j = await tw("GET", "/channel_points/custom_rewards?" + twB() + "&only_manageable_rewards=true"), have = new Set();
            for (const d of j.data || []) { have.add(d.id); cfg.rewards[d.id] = Object.assign({ mode: "queue", link: null }, cfg.rewards[d.id], { title: d.title, cost: d.cost, paused: d.is_paused }); }
            for (const id of Object.keys(cfg.rewards)) if (!have.has(id)) delete cfg.rewards[id]; save(); }
        } catch (e) { return send(s, 200, { ok: false, error: e.message, rewards: cfg.rewards, keys: deckKeys() }); }
        return send(s, 200, { ok: true, rewards: cfg.rewards, keys: deckKeys(), paused: !!cfg.rewardsPaused }); }
      if (p === "/api/twset" && post) { const d = JSON.parse(await body(q));
        if (d.hype) cfg.hypeSet = { on: d.hype.on !== false, sens: ["niedrig", "mittel", "hoch"].includes(d.hype.sens) ? d.hype.sens : "mittel", auto: d.hype.auto === true };
        if (d.radar) cfg.radarSet = { on: d.radar.on !== false, min: Math.min(50, Math.max(1, +d.radar.min || 3)), friends: String(d.radar.friends || "").slice(0, 2000) };
        save(); return send(s, 200, twSet()); }
      if (p === "/api/report") { if (!cfg.lastReport || !fs.existsSync(cfg.lastReport)) return send(s, 404, "Noch kein Stream-Report vorhanden.", "text/plain; charset=utf-8"); return send(s, 200, fs.readFileSync(cfg.lastReport, "utf8"), "text/html; charset=utf-8"); }
      if (p === "/api/report/test" && post) { const f = await writeReport({ start: Date.now() - 5400000, peak: 23, title: "Test-Stream", game: "Test", seen: new Set(), golden: [{ t: Date.now() - 3000000, note: "Beispiel", done: "Replay" }], raids: [{ t: Date.now() - 600000, name: "Beispielkanal", login: "beispielkanal", viewers: 12 }] }); return send(s, 200, { ok: true, file: f }); }
      if (p === "/api/twitchqr") return twFlow ? send(s, 200, qrSvg(twFlow.url), "image/svg+xml") : send(s, 404, {});
      if (p === "/api/danger") { // PC-Tasten freigeben: nur am PC selbst
        if (post) { const d = JSON.parse(await body(q, 20000)); const ok = new Set(cfg.okDanger || []);
          if (typeof d.allow === "string" && dangerPend.has(d.allow)) { ok.add(d.allow); dangerPend.delete(d.allow); }
          if (typeof d.deny === "string") dangerPend.delete(d.deny);
          if (typeof d.remove === "string") ok.delete(d.remove);
          cfg.okDanger = [...ok]; save(); }
        const show = x => { const [a, v] = JSON.parse(x); return { sig: x, a, v }; };
        return send(s, 200, { pending: [...dangerPend.keys()].map(show), ok: (cfg.okDanger || []).map(show) }); }
      if (p === "/api/streamer" && post) { const d = JSON.parse(await body(q)); if (typeof d.on === "boolean") { cfg.streamer = d.on; save(); } return send(s, 200, { on: cfg.streamer !== false, active: smOn() }); }
      if (p === "/api/notify") { if (post) { const d = JSON.parse(await body(q)); cfg.notify = Object.assign({}, cfg.notify); for (const k of ["all", "mod", "batt", "err"]) if (typeof d[k] === "boolean") cfg.notify[k] = d[k]; save(); }
        return send(s, 200, Object.assign({ all: true, mod: true, batt: true, err: true }, cfg.notify)); }
      if (p === "/api/sound" && post) {
        const { name, data } = JSON.parse(await body(q, 40e6)), buf = Buffer.from(String(data), "base64");
        const m = /\.(mp3|wav|m4a|wma|aac)$/i.exec(String(name)); if (!m) throw new Error("Nur mp3, wav, m4a, wma oder aac");
        if (buf.length > 25e6) throw new Error("Datei zu groß (max. 25 MB)");
        const base = String(name).slice(0, -m[0].length).replace(/[^A-Za-z0-9ÄÖÜäöüß _-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "sound";
        let n = base + m[0].toLowerCase(), i = 2; while (fs.existsSync(path.join(SOUNDS, n))) n = `${base}-${i++}${m[0].toLowerCase()}`;
        fs.writeFileSync(path.join(SOUNDS, n), buf); return send(s, 200, { ok: true, name: n });
      }
      if (p === "/api/sound/delete" && post) { const f = path.join(SOUNDS, path.basename(String((JSON.parse(await body(q))).name))); if (fs.existsSync(f)) fs.unlinkSync(f); return send(s, 200, { ok: true }); }
      if (p === "/api/sound/play" && post) { try { playSound(JSON.parse(await body(q)).name); return send(s, 200, { ok: true }); } catch (e) { return send(s, 200, { ok: false, error: e.message }); } }
      if (p === "/api/sounds/open" && post) { require("child_process").spawn("explorer.exe", [SOUNDS], { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); return send(s, 200, { ok: true }); }
      if (p === "/api/icons/open" && post) { require("child_process").spawn("explorer.exe", [ICONS], { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); return send(s, 200, { ok: true }); }
      if (p === "/api/mod") {
        if (post) { const d = JSON.parse(await body(q)); if (typeof d.on === "boolean") cfg.modOn = d.on; if (d.regen) { for (const k of Object.keys(cfg.modTrust)) if (cfg.modTrust[k].link === "0") delete cfg.modTrust[k]; cfg.modToken = crypto.randomBytes(9).toString("hex"); for (const m of modSess.values()) if (m.link === "0" && (m.state === "ok" || m.state === "pending")) m.state = "ended"; }
          if (typeof d.general === "boolean") { cfg.modGeneralOff = !d.general; if (!d.general) for (const m of modSess.values()) if (m.link === "0" && (m.state === "ok" || m.state === "pending")) m.state = "kicked"; }
          if (typeof d.untrust === "string") { for (const k of Object.keys(cfg.modTrust)) if (cfg.modTrust[k].link === d.untrust) delete cfg.modTrust[k]; for (const m of modSess.values()) if (m.link === d.untrust && (m.state === "ok" || m.state === "pending")) m.state = "kicked"; }
          if (typeof d.add === "string" && cfg.modLinks.length < 20 && !cfg.modLinks.length && cfg.modGeneralOff === undefined) cfg.modGeneralOff = true; // ab dem ersten persönlichen Link: allgemeinen Link sperren
          if (typeof d.add === "string" && cfg.modLinks.length < 20) { const nm = d.add.replace(/[^A-Za-z0-9ÄÖÜäöüß _.-]+/g, "").trim().slice(0, 20); if (nm) cfg.modLinks.push({ id: crypto.randomBytes(4).toString("hex"), name: nm, token: crypto.randomBytes(9).toString("hex") }); }
          if (typeof d.del === "string") { for (const k of Object.keys(cfg.modTrust)) if (cfg.modTrust[k].link === d.del) delete cfg.modTrust[k]; cfg.modLinks = cfg.modLinks.filter(l => l.id !== d.del); for (const m of modSess.values()) if (m.link === d.del && (m.state === "ok" || m.state === "pending")) m.state = "kicked"; } if (d.on === false) modEndAll("ended"); save(); }
        return send(s, 200, { on: cfg.modOn === true, url: `http://${lanIp()}:${PORT}/?t=${cfg.modToken}`, ext: tunBase() ? `${tunBase()}/?t=${cfg.modToken}` : "", prof: cfg.modProf || "", general: !cfg.modGeneralOff, trust0: Object.values(cfg.modTrust).filter(x => x.link === "0").length, links: cfg.modLinks.map(l => ({ id: l.id, name: l.name, trusted: Object.values(cfg.modTrust).filter(x => x.link === l.id).map(x => x.ua), url: `http://${lanIp()}:${PORT}/?t=${l.token}`, ext: tunBase() ? `${tunBase()}/?t=${l.token}` : "" })) });
      }
      if (p === "/api/modqr" && u.searchParams.get("id")) { const l = cfg.modLinks.find(x => x.id === u.searchParams.get("id")); if (!l) return send(s, 404, {}); return send(s, 200, qrSvg(tunBase() && u.searchParams.get("x") ? `${tunBase()}/?t=${l.token}` : `http://${lanIp()}:${PORT}/?t=${l.token}`), "image/svg+xml"); }
      if (p === "/api/modqr") return send(s, 200, qrSvg(tunBase() && u.searchParams.get("x") ? `${tunBase()}/?t=${cfg.modToken}` : `http://${lanIp()}:${PORT}/?t=${cfg.modToken}`), "image/svg+xml");
      if (p === "/api/tunnel") {
        if (post) { const d = JSON.parse(await body(q)); cfg.tunnel = Object.assign({ mode: "cloudflare", customUrl: "", owner: false }, cfg.tunnel);
          if (d.mode === "cloudflare" || d.mode === "custom") cfg.tunnel.mode = d.mode;
          if (typeof d.customUrl === "string") cfg.tunnel.customUrl = d.customUrl.trim().slice(0, 200);
          if (typeof d.owner === "boolean") cfg.tunnel.owner = d.owner;
          save(); if (d.on === true) tunStart(); if (d.on === false) tunStop(); }
        const t = Object.assign({ mode: "cloudflare", customUrl: "", owner: false }, cfg.tunnel);
        return send(s, 200, { state: tun.state, err: tun.err, url: tunBase(), mode: t.mode, customUrl: t.customUrl, owner: t.owner, port: EXTPORT, ownerUrl: tunBase() && t.owner ? `${tunBase()}/?t=${cfg.token}` : "" });
      }
      if (p === "/api/ownqr") return send(s, 200, qrSvg(tunBase() && cfg.tunnel && cfg.tunnel.owner ? `${tunBase()}/?t=${cfg.token}` : `http://${lanIp()}:${PORT}/?t=${cfg.token}`), "image/svg+xml");
      if (p === "/api/owner-regen" && post) { cfg.token = crypto.randomBytes(16).toString("hex"); save(); closeStreams(); return send(s, 200, { ok: true }); }
      if (p === "/api/info") return send(s, 200, { url: `http://${lanIp()}:${PORT}/?t=${cfg.token}`, obs: cfg.obs });
      if (p === "/api/obs" && post) {
        const o = JSON.parse(await body(q));
        cfg.obs = { host: o.host || "127.0.0.1", port: +o.port || 4455, password: o.password || "" };
        save(); obs = null; if (obsWs) obsWs.close();
        return send(s, 200, { ok: true });
      }
      if (p === "/board") return send(s, 200, BOARDHTML, "text/html; charset=utf-8");
      if (p === "/api/board/stream") { s.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" }); s.write(`data: ${JSON.stringify({ op: "init", strokes: board.strokes, vis: board.vis })}\n\n`); board.clients.add(s); q.on("close", () => board.clients.delete(s)); return; }
      if (p === "/api/wizseen") return send(s, 200, { n: tabSeen });
      if (p === "/api/wiz") { if (post) { cfg.wiz = true; save(); } return send(s, 200, { done: cfg.wiz === true || !!(cfg.deck && cfg.deck.pages) }); }
      if (p === "/api/backup") { // Sicherung: Decks, Profile, Icons, Sounds und Texte. Keine Schlüssel, kein OBS-Passwort.
        const dir = (d, ok) => { const o = {}; for (const f of fs.readdirSync(d)) if (ok.test(f)) o[f] = fs.readFileSync(path.join(d, f)).toString("base64"); return o; };
        const profiles = {}; for (const f of fs.readdirSync(PROF)) if (f.endsWith(".json")) try { profiles[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(PROF, f), "utf8")); } catch (e) {}
        const out = { app: "BKTabPad", version: VERSION, date: new Date().toISOString(), deck: cfg.deck || null, profiles, modQuick: cfg.modQuick || null, ren: cfg.ren || null, icons: dir(ICONS, /\.png$/i), sounds: {} };
        let size = 0; const snd = dir(SOUNDS, /\.(mp3|wav|m4a|wma|ogg|flac|aac)$/i); for (const k in snd) size += snd[k].length;
        if (size <= 60e6) out.sounds = snd; else out.soundsSkipped = Object.keys(snd).length;
        const js = JSON.stringify(out);
        s.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="BKTabPad-Sicherung-${(d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)(new Date())}.json"`, "Cache-Control": "no-store" });
        return s.end(js);
      }
      if (p === "/api/restore" && post) {
        let b; try { b = JSON.parse(await body(q, 120e6)); } catch (e) { return send(s, 200, { ok: false, error: "Die Datei ist keine gültige Sicherung oder zu groß." }); }
        if (!b || b.app !== "BKTabPad" || !(b.deck === null || (b.deck && Array.isArray(b.deck.pages)))) return send(s, 200, { ok: false, error: "Das ist keine BK-TabPad-Sicherung." });
        const RISK = /^(Programm starten|Tastenkürzel senden|Text einfügen|Webseite öffnen)$/, risky = [], decks = [["Hauptdeck", b.deck]].concat(Object.entries(b.profiles || {}).map(([k, v]) => ["Profil " + k, v]));
        for (const [dn, d] of decks) for (const pg of (d && d.pages) || []) for (const c of Object.values(pg.cells || {})) { if (!c) continue;
          if (RISK.test(c.action || "")) risky.push({ c, where: `${dn} · ${pg.name} · ${c.label || c.action}`, what: `${c.action}: ${String(c.value || "").slice(0, 120)}` });
          if (Array.isArray(c.steps)) for (const st of c.steps) if (st && RISK.test(st.a || "")) risky.push({ c, step: st, where: `${dn} · ${pg.name} · ${c.label || "Panik-Taste"} (Schritt)`, what: `${st.a}: ${String(st.v || "").slice(0, 120)}` }); }
        if (u.searchParams.get("check")) return send(s, 200, { ok: true, risky: risky.map(r => ({ where: r.where, what: r.what })) });
        if (u.searchParams.get("clear")) for (const r of risky) { if (r.step) { r.step.a = "Warten (Sekunden)"; r.step.v = "0"; } else { r.c.action = "Keine Aktion"; r.c.value = ""; } }
        const n = { profiles: 0, icons: 0, sounds: 0 };
        if (b.deck) cfg.deck = b.deck;
        for (const [k, v] of Object.entries(b.profiles || {})) if (profName(k) && v && Array.isArray(v.pages)) { fs.writeFileSync(profFile(k), JSON.stringify(v)); n.profiles++; }
        const put = (d, o, ok, key) => { for (const [k, v] of Object.entries(o || {})) { const f = path.basename(String(k)); if (ok.test(f) && typeof v === "string") { fs.writeFileSync(path.join(d, f), Buffer.from(v, "base64")); n[key]++; } } };
        put(ICONS, b.icons, /^[^\\/:*?"<>|]+\.png$/i, "icons"); put(SOUNDS, b.sounds, /^[^\\/:*?"<>|]+\.(mp3|wav|m4a|wma|ogg|flac|aac)$/i, "sounds");
        if (b.modQuick) cfg.modQuick = { mod: qClean(b.modQuick.mod, QDEF.mod), own: qClean(b.modQuick.own, QDEF.own) };
        if (b.ren && typeof b.ren.on === "boolean") cfg.ren = { on: b.ren.on };
        cfg.wiz = true; save(); deckRev++;
        return send(s, 200, Object.assign({ ok: true, pages: b.deck ? b.deck.pages.length : 0 }, n));
      }
      if (p === "/api/obs/test" && post) {
        try { const v = await obsReq("GetVersion"); return send(s, 200, { ok: true, msg: "Verbunden mit OBS " + v.obsVersion }); }
        catch (e) { return send(s, 200, { ok: false, msg: e.message }); }
      }
    }
    send(s, 404, { error: "nicht gefunden" });
  } catch (e) { send(s, 500, { ok: false, error: e.message }); }
};
const srv = http.createServer(handle(false));
const srvExt = http.createServer(handle(true));
srvExt.on("error", e => { console.log(`Port ${EXTPORT} (Fernzugriff) ist nicht verfügbar: ${e.message}`); });
srvExt.listen(EXTPORT, "127.0.0.1");
srv.on("error", e => { console.log(`Port ${PORT} ist nicht verfügbar: ${e.message}`); process.exit(1); });
srv.listen(PORT, "0.0.0.0", () => {
  console.log(`\nBK TabPad ${VERSION} läuft.\n\nLink fürs Tablet:\n${`http://${lanIp()}:${PORT}/?t=${cfg.token}`}\n\nPC-Fenster: http://localhost:${PORT}/pc\nDieses Fenster bitte offen lassen.\n`);
  if (!process.argv.includes("--leise")) exec(`start http://localhost:${PORT}/pc`);
});

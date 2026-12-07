// Erzeugt build/Manifest.g.cs (SHA-256-Fingerabdruecke der Kerndateien) und build/version.iss
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = path.join(__dirname, "..");
const files = ["server.js", "LIZENZ.txt"];
// Mitgelieferte Fremdprogramme mitpruefen, aber nur wenn sie beim Bauen vorhanden sind
// (cloudflared ist optional). Pruefung beim Start kostet dann ein paar Zehntelsekunden mehr.
for (const f of ["node/node.exe", "cloudflared.exe"]) if (fs.existsSync(path.join(root, f))) files.push(f);
const walk = d => { for (const f of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const rel = d + "/" + f.name; f.isDirectory() ? walk(rel) : files.push(rel); } };
walk("public"); walk("qr"); files.sort();
const lines = files.map(f => `        "${f}|${crypto.createHash("sha256").update(fs.readFileSync(path.join(root, f))).digest("hex")}"`);
fs.mkdirSync(path.join(root, "build"), { recursive: true });
const v = /VERSION = "([^"]+)"/.exec(fs.readFileSync(path.join(root, "server.js"), "utf8"))[1];
const nv = (v.split(".").map(n => parseInt(n, 10) || 0).concat([0, 0, 0, 0])).slice(0, 4).join("."); // z. B. 1.0 -> 1.0.0.0
const asm = ["using System.Reflection;",
  '[assembly: AssemblyTitle("BK TabPad")]', '[assembly: AssemblyDescription("BK TabPad - Tablet-Steuerpult für OBS und Twitch")]',
  '[assembly: AssemblyProduct("BK TabPad")]', '[assembly: AssemblyCompany("BlackKrocko")]', '[assembly: AssemblyCopyright("© BlackKrocko")]',
  `[assembly: AssemblyVersion("${nv}")]`, `[assembly: AssemblyFileVersion("${nv}")]`, `[assembly: AssemblyInformationalVersion("${v}")]`].join("\n");
fs.writeFileSync(path.join(root, "build", "Manifest.g.cs"), "\ufeff// automatisch erzeugt\n" + asm + "\nstatic class Manifest\n{\n    public static readonly string[] Files = new string[]\n    {\n" + lines.join(",\n") + "\n    };\n}\n");
fs.writeFileSync(path.join(root, "build", "version.iss"), `#define Version "${v}"\n`);
console.log("Fingerabdruecke fuer " + files.length + " Dateien erzeugt, Version " + v);

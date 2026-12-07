# BK TabPad selbst bauen

Die offiziellen Setup-Dateien baut GitHub automatisch aus diesem Quelltext (siehe `.github/workflows/build.yml`).
So baust du sie selbst auf einem Windows-PC:

1. Einmalig **Inno Setup 6** installieren (kostenlos): https://jrsoftware.org/isdl.php
2. Diesen Quelltext herunterladen (grüner Knopf **Code → Download ZIP**) und entpacken.
3. `Bauen.bat` doppelklicken und warten, bis „Fertig“ dasteht.
   Beim ersten Mal lädt das Skript Node.js (v22 LTS, von nodejs.org) und cloudflared (von GitHub/Cloudflare) herunter.
4. Im Ordner `Fertig` liegen `BK-TabPad-Setup-<Version>.exe` und `Pruefsumme.txt`.

## Gut zu wissen

- **Version ändern:** `VERSION` oben in `server.js`, die erste Zeile von `Anleitung.txt` und `version` in `package.json`.
- **Nach jeder Änderung neu bauen.** Das Programm prüft beim Start, ob seine Dateien noch zum Bau passen (SHA-256-Fingerabdrücke aus `tools/manifest.js`), und startet sonst nicht.
- **Node.js oder cloudflared aktualisieren:** den Ordner `node` bzw. `cloudflared.exe` löschen und neu bauen.

## Aufbau

| Datei / Ordner | Inhalt |
|---|---|
| `server.js` | Der eigentliche Server (Node.js): OBS-WebSocket, Twitch, Tablet-Seiten, Sicherheit |
| `public/` | Tablet-Oberfläche (`index.html`) und PC-Fenster (`pc.html`) |
| `BKTabPad.cs` | Kleines Windows-Programm neben der Uhr (Tray): startet den Server, Verschlüsselung (DPAPI), Tasten, Text, Sounds, Entfernen |
| `BKTabPad.iss` | Installationsprogramm (Inno Setup) |
| `tools/manifest.js` | Erzeugt die Fingerabdrücke und die Versionsinfos |
| `qr/` | QR-Code-Generator (MIT, Kazuhiko Arase) |

## Veränderte Fassungen

Trage in `server.js` bei `TW_BUILTIN` eine **eigene Twitch-Client-ID** ein (https://dev.twitch.tv/console). Die vorhandene gehört zur offiziellen Fassung.

Bitte beachte außerdem die Zusatzbedingungen in `ADDITIONAL-TERMS.txt`: anderer Name, eigenes Logo statt Krokodil, „Made by BlackKrocko“ bleibt sichtbar und die Fassung ist als verändert gekennzeichnet.

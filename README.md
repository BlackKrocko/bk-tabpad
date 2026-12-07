 🐊 BK TabPad

**Dein Tablet als Steuerpult für OBS und Twitch – kostenlos, ohne Abo, ohne Tastenlimit.**
Auch alte Tablets wie ein Fire HD funktionieren.

Made by **BlackKrocko** · [Twitch](https://www.twitch.tv/blackkrocko) · [YouTube](https://www.youtube.com/@Blackkrocko) · [Discord](https://discord.gg/a5kaGDQ7nc)

---

## 📥 Download

👉 **[Neueste Version herunterladen](https://github.com/BlackKrocko/bk-tabpad/releases/latest)**

Lade BK TabPad **nur hier** herunter. Bei jeder Version liegt eine `Pruefsumme.txt` mit Prüfsumme und Link zum Virenscan bei.

---

## ✨ Was BK TabPad kann

- **Eigene Tasten und Seiten:** Szenen wechseln, Quellen ein- und ausblenden, Mikrofon stummschalten, Lautstärke regeln, Stream und Aufnahme steuern, Sounds abspielen und vieles mehr.
- **Twitch direkt am Tablet:** Clips und Marker setzen, Werbung verschieben, Raids, Schutzmodus, Kanalpunkte und mehr. Titel, Ankündigungen, Shoutouts und Timeouts (1 bis 60 Minuten, Namen aus dem Chat antippen) frei eintippen.
- **Mod-Zugang:** Deine Mods bekommen ein eigenes, eingeschränktes Deck. Neue Geräte brauchen einen 6-stelligen Kopplungscode, heikle Tasten deine Freigabe.
- **Wer ist verbunden?** Oben am Tablet siehst du deine Geräte und Mods und kannst Mods mit einem Tipp trennen.
- **Fernzugriff (optional):** auch unterwegs über mobile Daten, nur wenn du ihn einschaltest.
- **Live-Tafel und Teleprompter** für deinen Stream.
- **Streamer-Modus:** Solange OBS läuft, werden Links und QR-Codes im PC-Fenster verdeckt.
- **Update-Hinweis:** Gibt es eine neue Version, sagt dir BK TabPad Bescheid. Heruntergeladen wird nie etwas automatisch.

---

## 🖥️ Voraussetzungen

- Windows 10 oder 11
- OBS Studio (aktuelle Version empfohlen) mit eingeschaltetem WebSocket-Server
- Ein Tablet oder Handy mit Browser im **selben WLAN** wie der PC

---

## 🚀 Installation

1. `BK-TabPad-Setup-x.x.x.exe` von der [Download-Seite](https://github.com/BlackKrocko/bk-tabpad/releases/latest) herunterladen.
2. Setup starten und die Lizenz bis zum Ende lesen.
3. Nach der Installation öffnet sich das PC-Fenster mit einem Einrichtungs-Assistenten.
4. QR-Code mit dem Tablet scannen – fertig.

### ⚠️ Windows-Warnung beim ersten Start

BK TabPad ist ein kostenloses Hobbyprojekt und **nicht digital signiert**. Deshalb kann Windows warnen:

- **Browser:** „wird selten heruntergeladen“ → bei den drei Punkten **Beibehalten** wählen.
- **„Der Computer wurde durch Windows geschützt“** → **Weitere Informationen** → **Trotzdem ausführen**.
- **„Smart App Control hat eine App blockiert“** → Auf manchen Windows-11-PCs ist Smart App Control eingeschaltet. Es blockiert unsignierte Programme ohne Ausnahme. Ich empfehle nicht, es nur für BK TabPad auszuschalten. Mehr dazu in der Anleitung.

Wenn du unsicher bist: Vergleiche die Prüfsumme und schau dir den Virenscan in der `Pruefsumme.txt` an.

---

## 🔆 Tablet bleibt nicht an?

Empfohlen: Tablet beim Streamen **ans Ladekabel** und in den Entwickleroptionen **„Aktiv lassen“** einschalten. Das funktioniert **nur mit Ladekabel**, dann aber zuverlässig.

**Entwickleroptionen freischalten (einmalig):**
- **Samsung:** Einstellungen → Tablet-Info → Softwareinformationen → 7× schnell auf **Buildnummer** tippen
- **Andere Android-Tablets:** Einstellungen → Über das Tablet → 7× schnell auf **Buildnummer** tippen
- **Fire-Tablet:** Einstellungen → Gerätoptionen → Info zum Fire-Tablet → 7× schnell auf **Seriennummer** tippen

Danach unter **Entwickleroptionen** den Schalter **„Aktiv lassen“** einschalten.

**iPad:** Einstellungen → Anzeige & Helligkeit → Automatische Sperre → **Nie**.

Ohne Ladekabel hilft oft schon, den **Energiesparmodus** auszuschalten. Weitere Schritte zeigt BK TabPad selbst unter Einstellungen → **„Bildschirm geht trotzdem aus?“**.

---

## 🔒 Sicherheit

- Dein Tablet-Link ist **wie ein Passwort**. Zeige ihn und den QR-Code **nie im Stream** oder auf Screenshots.
- Nutze BK TabPad nur im **eigenen WLAN**, nicht in fremden Netzen.
- Gib jedem Mod einen **eigenen Link**, dann kannst du einzelne Mods sperren.
- Ist dein Link doch einmal sichtbar geworden: im PC-Fenster **„Neuen Tablet-Link erzeugen“**.
- OBS-Passwort und Twitch-Schlüssel werden **verschlüsselt** gespeichert und nie an mich oder Dritte geschickt.
- Tasten, die **Programme starten, Tastenkürzel senden oder Text eintippen**, musst du einmal im PC-Fenster freigeben. Über den Fernzugriff funktionieren sie nie.

**Sicherheitslücke gefunden?** Bitte nicht öffentlich posten, siehe [SECURITY.md](SECURITY.md).

---

## 🗑️ Entfernen

Startmenü → BK TabPad → **BK TabPad deinstallieren**.
Klappt das nicht: Rechtsklick auf das BK-TabPad-Symbol neben der Uhr → **BK TabPad entfernen …**

---

## 🐞 Fehler melden

Auf meinem [Discord](https://discord.gg/a5kaGDQ7nc) im Kanal für BK-TabPad-Fehlermeldungen. Bitte gib Version, Windows-Version und Tablet an.

---

## 📄 Lizenz und Haftung

BK TabPad ist **kostenlos und Open Source** – auch für monetarisierte Kanäle.
Der Programmcode steht unter der **GNU AGPL-3.0** ([LICENSE](LICENSE)) mit [Zusatzbedingungen](ADDITIONAL-TERMS.txt):

- „Made by BlackKrocko“ bleibt in der Oberfläche sichtbar, auch in veränderten Fassungen.
- Veränderte Fassungen müssen als verändert gekennzeichnet sein und einen **anderen Namen** tragen.
- Name, Krokodil-Maskottchen und Programmsymbol bleiben als **Marke** geschützt: Veränderte Fassungen dürfen sie nicht als eigenen Namen oder eigenes Logo verwenden.

Eine deutsche Zusammenfassung steht in [LIZENZ.txt](LIZENZ.txt) und wird bei der Installation angezeigt.
Bitte verlinke am liebsten diese Seite statt die Datei weiterzugeben – nur hier gibt es die geprüfte Fassung mit Prüfsumme.

Die Nutzung erfolgt **ohne Gewähr und auf eigenes Risiko**. Halte BK TabPad aktuell – insbesondere bei Sicherheitsupdates.

„OBS Studio“, „Twitch“ und „Stream Deck“ sind Marken ihrer jeweiligen Inhaber. BK TabPad steht in keiner Verbindung zu ihnen.

---

## 🛠️ Quelltext und selbst bauen

Der komplette Quelltext liegt in diesem Repository. Die Setup-Dateien baut GitHub automatisch daraus.
Wie du selbst baust, steht in [BAUEN.md](BAUEN.md).

---

## ✍️ Code signing policy

BK TabPad hat die kostenlose Code-Signierung für Open-Source-Projekte bei der SignPath Foundation beantragt. Nach der Zusage gilt:
**Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).**

- Signiert werden nur Setup-Dateien, die GitHub aus diesem Repository baut ([build.yml](.github/workflows/build.yml)). Jede Signierung wird von Hand freigegeben.
- **Team:** Authors, Reviewers und Approvers: [BlackKrocko](https://github.com/BlackKrocko). Beiträge anderer prüft BlackKrocko vor der Übernahme.
- Alle Team-Mitglieder nutzen Zwei-Faktor-Anmeldung bei GitHub und SignPath.

### Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. Exceptions, all described in the license shown during installation:
- **GitHub:** BK TabPad asks GitHub whether a new version exists. No user data is sent.
- **Twitch:** only if you connect your Twitch account.
- **Cloudflare:** only if you turn on remote access (tunnel).

Deutsch: BK TabPad schickt keine Daten an mich oder an Dritte. Verbindungen entstehen nur zu GitHub (Prüfung auf neue Versionen, ohne Nutzerdaten), zu Twitch (wenn du dein Konto verbindest) und zu Cloudflare (nur bei eingeschaltetem Fernzugriff).

---

## 🤝 Entstehung

Idee, Konzept und Tests: **BlackKrocko**, mit viel Feedback aus dem Freundeskreis.
Programmiert in Zusammenarbeit mit der KI Claude (Anthropic).

---



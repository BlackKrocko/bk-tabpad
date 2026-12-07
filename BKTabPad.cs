// BK TabPad - Programm mit Symbol neben der Uhr (Tray). Made by BlackKrocko.
// Startet den Server unsichtbar im Hintergrund, prüft die Programmdateien und zeigt Hinweise am PC.
// Wird mit dem in Windows enthaltenen Compiler csc.exe gebaut (siehe Bauen.bat), C# 5 genügt.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Program
{
    const int Port = 8765;
    const string AppName = "BK TabPad";
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    static NotifyIcon tray;
    static Process node;
    static StreamWriter log;
    static readonly object logLock = new object();
    static string dir, logPath;
    static Control ui;
    static bool exiting;
    static System.Windows.Forms.Timer alertTimer;

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--schutz") { Schutz(); return; }
        // Helfer für den Server: Tasten, Text und Sounds direkt mit Windows-Funktionen statt über PowerShell
        if (args.Length == 4 && args[0] == "--tasten") { try { Tasten(args[1], args[2], args[3]); } catch { Environment.Exit(1); } return; }
        if (args.Length == 1 && args[0] == "--text") { try { TextEinfuegen(); } catch { Environment.Exit(1); } return; }
        if (args.Length == 2 && args[0] == "--sound") { try { SoundAbspielen(args[1]); } catch { Environment.Exit(1); } return; }
        bool quiet = Array.IndexOf(args, "--leise") >= 0;
        bool created;
        Mutex mutex = new Mutex(true, "BKTabPad-EinzelInstanz", out created);
        if (!created)
        {
            if (!quiet) OpenWindow();
            return;
        }

        dir = AppDomain.CurrentDomain.BaseDirectory;
        string bad;
        if (!VerifyFiles(out bad))
        {
            MessageBox.Show(
                "Die Programmdateien wurden verändert oder sind unvollständig (" + bad + ").\n\n" +
                "Bitte installiere BK TabPad neu. Lade es nur über die offiziellen Links von BlackKrocko herunter.",
                AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        string root = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        string data = Path.Combine(root, "BKTabPad"), old = Path.Combine(root, "TabletDeck");
        try { if (!Directory.Exists(data) && Directory.Exists(old)) Directory.Move(old, data); } catch { }
        Directory.CreateDirectory(data);
        logPath = Path.Combine(data, "log.txt");
        try
        {
            log = new StreamWriter(new FileStream(logPath, FileMode.Create, FileAccess.Write, FileShare.ReadWrite));
            log.AutoFlush = true;
        }
        catch { }

        Application.EnableVisualStyles();
        ui = new Control();
        ui.CreateControl();
        IntPtr handle = ui.Handle;

        tray = new NotifyIcon();
        tray.Icon = GetIcon();
        tray.Text = AppName;
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("Fenster öffnen (QR-Code)", null, delegate { OpenWindow(); });
        menu.Items.Add("Link kopieren", null, delegate { CopyLink(); });
        ToolStripMenuItem auto = new ToolStripMenuItem("Mit Windows starten");
        auto.Checked = IsAutostart();
        auto.Click += delegate { bool on = !auto.Checked; SetAutostart(on); auto.Checked = on; };
        menu.Items.Add(auto);
        menu.Items.Add("Protokoll anzeigen", null, delegate { try { Process.Start(logPath); } catch { } });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("BK TabPad entfernen …", null, delegate { Uninstall(); });
        menu.Items.Add("Beenden", null, delegate { ExitApp(); });
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { OpenWindow(); };
        tray.Visible = true;

        if (!StartServer()) { ExitApp(); return; }

        alertTimer = new System.Windows.Forms.Timer();
        alertTimer.Interval = 5000;
        alertTimer.Tick += delegate { CheckAlert(); };
        alertTimer.Start();

        if (!quiet)
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                if (WaitForServer()) ui.BeginInvoke(new MethodInvoker(OpenWindow));
            });
        }

        Application.Run();
        GC.KeepAlive(mutex);
    }

    // Hilfsfunktion für den Server: ver- oder entschlüsselt Zugangsdaten mit dem Windows-Datenschutz (DPAPI, nur dieses Windows-Konto).
    // Eingabe: erste Zeile "enc" oder "dec", danach je Zeile ein Base64-Wert. Ausgabe: je Zeile das Ergebnis in Base64 oder "-" bei Fehler.
    static void Schutz()
    {
        byte[] ent = Encoding.UTF8.GetBytes("BKTabPad");
        StreamReader inp = new StreamReader(Console.OpenStandardInput(), Encoding.ASCII);
        string op = inp.ReadLine(), line;
        StringBuilder sb = new StringBuilder();
        while ((line = inp.ReadLine()) != null)
        {
            line = line.Trim();
            if (line.Length == 0) continue;
            string r = "-";
            try
            {
                byte[] b = Convert.FromBase64String(line);
                byte[] x = op == "enc" ? ProtectedData.Protect(b, ent, DataProtectionScope.CurrentUser)
                         : op == "dec" ? ProtectedData.Unprotect(b, ent, DataProtectionScope.CurrentUser) : null;
                if (x != null) r = Convert.ToBase64String(x);
            }
            catch { }
            sb.Append(r).Append('\n');
        }
        StreamWriter outp = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
        outp.Write(sb.ToString());
        outp.Flush();
    }

    // Vergleicht die Kerndateien mit den Fingerabdrücken, die beim Bauen in diese EXE eingebettet wurden.
    static bool VerifyFiles(out string bad)
    {
        bad = null;
        if (Manifest.Files.Length == 0) return true;
        foreach (string entry in Manifest.Files)
        {
            int i = entry.LastIndexOf('|');
            string rel = entry.Substring(0, i), want = entry.Substring(i + 1);
            string path = Path.Combine(dir, rel.Replace('/', '\\'));
            if (!File.Exists(path)) { bad = rel; return false; }
            string got;
            using (SHA256 sha = SHA256.Create())
            using (FileStream fs = File.OpenRead(path))
            {
                got = BitConverter.ToString(sha.ComputeHash(fs)).Replace("-", "").ToLowerInvariant();
            }
            if (got != want) { bad = rel; return false; }
        }
        return true;
    }

    static bool StartServer()
    {
        string nodeExe = Path.Combine(dir, "node", "node.exe");
        if (!File.Exists(nodeExe)) nodeExe = "node";
        string args = "server.js --leise --parent=" + Process.GetCurrentProcess().Id;
        ProcessStartInfo psi = new ProcessStartInfo(nodeExe, args);
        psi.WorkingDirectory = dir;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        node = new Process();
        node.StartInfo = psi;
        node.EnableRaisingEvents = true;
        node.OutputDataReceived += LogLine;
        node.ErrorDataReceived += LogLine;
        node.Exited += NodeExited;
        try
        {
            node.Start();
        }
        catch (Exception ex)
        {
            MessageBox.Show("Der Server konnte nicht gestartet werden:\n" + ex.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return false;
        }
        node.BeginOutputReadLine();
        node.BeginErrorReadLine();
        return true;
    }

    static void LogLine(object sender, DataReceivedEventArgs e)
    {
        if (e.Data == null) return;
        lock (logLock)
        {
            try { log.WriteLine(DateTime.Now.ToString("HH:mm:ss") + " " + e.Data); } catch { }
        }
    }

    static void NodeExited(object sender, EventArgs e)
    {
        if (exiting) return;
        ui.BeginInvoke(new MethodInvoker(delegate
        {
            DialogResult r = MessageBox.Show(
                "BK TabPad wurde unerwartet beendet.\nMöchtest du das Protokoll ansehen?",
                AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
            if (r == DialogResult.Yes) { try { Process.Start(logPath); } catch { } }
            ExitApp();
        }));
    }

    static bool WaitForServer()
    {
        for (int i = 0; i < 40; i++)
        {
            try
            {
                using (TcpClient c = new TcpClient())
                {
                    c.Connect("127.0.0.1", Port);
                    return true;
                }
            }
            catch { Thread.Sleep(250); }
        }
        return false;
    }

    static void OpenWindow()
    {
        string url = "http://localhost:" + Port + "/pc";
        try { Process.Start("msedge.exe", "--app=" + url); }
        catch
        {
            try { Process.Start(url); } catch { }
        }
    }

    static string Get(string path)
    {
        using (WebClient w = new WebClient())
        {
            w.Encoding = Encoding.UTF8;
            return w.DownloadString("http://127.0.0.1:" + Port + path);
        }
    }

    // Fragt den Server alle paar Sekunden, ob es einen Hinweis für den PC gibt (zum Beispiel Tablet-Akku niedrig).
    static void CheckAlert()
    {
        try
        {
            string json = Get("/api/alert");
            Match m = Regex.Match(json, "\"msg\":\"((?:[^\"\\\\]|\\\\.)*)\"");
            if (m.Success) tray.ShowBalloonTip(8000, AppName, Regex.Unescape(m.Groups[1].Value), ToolTipIcon.Warning);
        }
        catch { }
    }

    static void CopyLink()
    {
        string link = null;
        try
        {
            Match m = Regex.Match(Get("/api/info"), "\"url\":\"([^\"]+)\"");
            if (m.Success) link = m.Groups[1].Value;
        }
        catch { }
        if (link == null) { tray.ShowBalloonTip(3000, AppName, "Der Link ist noch nicht verfügbar.", ToolTipIcon.Warning); return; }
        Clipboard.SetText(link);
        tray.ShowBalloonTip(3000, AppName, "Link kopiert. Öffne ihn im Tablet-Browser.", ToolTipIcon.Info);
    }

    static Icon GetIcon()
    {
        try
        {
            Icon i = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            if (i != null) return i;
        }
        catch { }
        return SystemIcons.Application;
    }

    static bool IsAutostart()
    {
        using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey))
        {
            return k != null && k.GetValue("BKTabPad") != null;
        }
    }

    static void SetAutostart(bool on)
    {
        using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RunKey, true))
        {
            if (k == null) return;
            if (on) k.SetValue("BKTabPad", "\"" + Application.ExecutablePath + "\" --leise");
            else { k.DeleteValue("BKTabPad", false); k.DeleteValue("TabletDeck", false); }
        }
    }

    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
    [DllImport("winmm.dll", CharSet = CharSet.Unicode)] static extern int mciSendString(string command, StringBuilder ret, int retLen, IntPtr callback);

    static void Key(byte vk, bool ext, bool up)
    {
        keybd_event(vk, (byte)MapVirtualKey(vk, 0), (ext ? 1u : 0u) | (up ? 2u : 0u), UIntPtr.Zero);
    }

    // --tasten "162,164" 70 0  →  Strg+Alt+F gedrückt und wieder losgelassen
    static void Tasten(string mods, string vk, string ext)
    {
        List<byte> m = new List<byte>();
        foreach (string x in mods.Split(new char[] { ',' }, StringSplitOptions.RemoveEmptyEntries)) m.Add(byte.Parse(x.Trim()));
        byte v = byte.Parse(vk); bool e = ext == "1";
        foreach (byte x in m) Key(x, false, false);
        Key(v, e, false); Thread.Sleep(40); Key(v, e, true);
        m.Reverse();
        foreach (byte x in m) Key(x, false, true);
    }

    // --text: Text (Base64, UTF-8) kommt über die Eingabe, wird in die Zwischenablage gelegt und mit Strg+V eingefügt
    static void TextEinfuegen()
    {
        string b = new StreamReader(Console.OpenStandardInput(), Encoding.ASCII).ReadToEnd().Trim();
        string t = Encoding.UTF8.GetString(Convert.FromBase64String(b));
        if (t.Length == 0) return;
        Clipboard.SetText(t);
        Thread.Sleep(150);
        Key(0xA2, false, false); Key(0x56, false, false); Thread.Sleep(40); Key(0x56, false, true); Key(0xA2, false, true);
        Thread.Sleep(100);
    }

    // --sound <Datei>: spielt MP3/WAV/WMA/M4A über die Windows-Mediensteuerung, bis zum Ende
    static void SoundAbspielen(string f)
    {
        if (!File.Exists(f) || f.IndexOf('"') >= 0) return;
        if (mciSendString("open \"" + f + "\" type mpegvideo alias bks", null, 0, IntPtr.Zero) != 0) return;
        mciSendString("play bks wait", null, 0, IntPtr.Zero);
        mciSendString("close bks", null, 0, IntPtr.Zero);
    }

    // Entfernen ohne das Deinstallationsprogramm (unins000.exe), z. B. wenn Windows-Smart-App-Control es blockiert.
    // Löscht alles direkt. Die gerade laufende BKTabPad.exe wird in den Temp-Ordner verschoben (laufende Programme
    // lassen sich verschieben, aber nicht löschen), danach ist der Programmordner leer und wird entfernt.
    static void ClearRo(string d)
    {
        try { foreach (string f in Directory.GetFiles(d, "*", SearchOption.AllDirectories)) try { File.SetAttributes(f, FileAttributes.Normal); } catch { } } catch { }
    }

    static void Uninstall()
    {
        if (MessageBox.Show("Soll BK TabPad von diesem PC entfernt werden?", AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        bool data = MessageBox.Show("Sollen auch deine Tasten, Seiten und eigenen Bilder gelöscht werden?\r\nWähle \"Nein\", wenn du sie für eine spätere Neuinstallation behalten möchtest.", AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
        try { if (node != null && !node.HasExited) { node.Kill(); node.WaitForExit(3000); } } catch { }
        Thread.Sleep(500);
        try { SetAutostart(false); } catch { }
        try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\{6E3B2F4A-9C1D-4B7E-8A52-1D0F7C9E3B64}_is1", false); } catch { }
        try { File.Delete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "BK TabPad.lnk")); } catch { }
        try { string sm = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "BK TabPad"); if (Directory.Exists(sm)) Directory.Delete(sm, true); } catch { }
        if (data)
            foreach (string n in new string[] { "BKTabPad", "TabletDeck" })
            {
                string p = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), n);
                try { if (Directory.Exists(p)) { ClearRo(p); Directory.Delete(p, true); } } catch { }
            }
        string d = dir.TrimEnd('\\'), me = Application.ExecutablePath;
        bool rest = false;
        // Sicherheitsprüfung: nur den eigenen Programmordner löschen, nie einen anderen Ordner
        if (Path.GetFileName(d).Equals("BK TabPad", StringComparison.OrdinalIgnoreCase) && File.Exists(Path.Combine(d, "server.js")))
        {
            ClearRo(d);
            foreach (string f in Directory.GetFiles(d, "*", SearchOption.AllDirectories))
                if (!f.Equals(me, StringComparison.OrdinalIgnoreCase)) try { File.Delete(f); } catch { rest = true; }
            try { string tmp = Path.Combine(Path.GetTempPath(), "BKTabPad-entfernt-" + DateTime.Now.Ticks + ".exe"); File.Move(me, tmp); } catch { rest = true; }
            try { Directory.Delete(d, true); } catch { rest = true; }
        }
        MessageBox.Show(rest ? "BK TabPad wurde entfernt. Ein paar Dateien waren noch in Benutzung. Lösch den Ordner\r\n" + d + "\r\nbitte von Hand, falls er noch da ist." : "BK TabPad wurde entfernt." + (data ? "" : "\r\nDeine Tasten und Einstellungen bleiben erhalten."), AppName, MessageBoxButtons.OK, MessageBoxIcon.Information);
        ExitApp();
    }

    static void ExitApp()
    {
        exiting = true;
        if (alertTimer != null) alertTimer.Stop();
        try { if (node != null && !node.HasExited) node.Kill(); } catch { }
        if (tray != null) { tray.Visible = false; tray.Dispose(); }
        Application.Exit();
    }
}

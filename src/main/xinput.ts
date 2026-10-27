// Accès aux manettes Xbox (XInput) et au volume de Windows, sans module natif : un processus
// PowerShell reste ouvert, compile une fois le code C# ci-dessous, puis reçoit des commandes sur son
// entrée standard. Chaque commande porte un numéro, repris dans sa réponse « = numéro … » : une réponse
// arrivée après l'abandon de sa commande ne peut pas être prise pour celle de la suivante. Il signale de
// lui-même l'appui sur le bouton Xbox par une ligne « ! guide » (même quand un jeu a le focus).
import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { powershell, type ProcessInfo } from './windows'
import type { LaunchGameWindow } from './launchMonitor'

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float level, Guid ctx);
  int j();
  int GetMasterVolumeLevelScalar(out float level);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, Guid ctx);
  int GetMute(out bool mute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid id, int ctx, int p, out IAudioEndpointVolume v); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

public static class AppJeuxPad {
  [StructLayout(LayoutKind.Sequential)] public struct Vibration { public ushort Left; public ushort Right; }
  [StructLayout(LayoutKind.Sequential)] public struct Pad { public ushort Buttons; public byte LT; public byte RT; public short LX; public short LY; public short RX; public short RY; }
  [StructLayout(LayoutKind.Sequential)] public struct State { public uint Packet; public Pad Gamepad; }
  [StructLayout(LayoutKind.Sequential)] public struct Battery { public byte Type; public byte Level; }
  [DllImport("xinput1_4.dll")] static extern int XInputSetState(int i, ref Vibration v);
  [DllImport("xinput1_4.dll", EntryPoint = "#100")] static extern int XInputGetStateEx(int i, ref State s);
  [DllImport("xinput1_4.dll")] static extern int XInputGetBatteryInformation(int i, byte devType, ref Battery b);

  static Timer stop;
  public static int Rumble(ushort left, ushort right, int ms) {
    var ok = new List<int>();
    for (int i = 0; i < 4; i++) { var v = new Vibration { Left = left, Right = right }; if (XInputSetState(i, ref v) == 0) ok.Add(i); }
    if (stop != null) stop.Dispose();
    var pads = ok.ToArray();
    stop = new Timer(_ => { foreach (var i in pads) { var z = new Vibration(); XInputSetState(i, ref z); } }, null, ms, Timeout.Infinite);
    return pads.Length;
  }

  // Type : 1 = filaire, 2 = piles, 3 = batterie ; niveau : 0 vide … 3 plein.
  public static string BatteryInfo() {
    for (int i = 0; i < 4; i++) {
      var s = new State();
      if (XInputGetStateEx(i, ref s) != 0) continue;
      var b = new Battery();
      if (XInputGetBatteryInformation(i, 0, ref b) == 0) return b.Type + " " + b.Level;
    }
    return "none";
  }

  public static void WatchGuide() {
    var t = new Thread(() => {
      var was = new bool[4];
      // Interroger un emplacement sans manette coûte cher à XInput : ces emplacements ne sont revus qu'environ toutes les 2 s.
      var skip = new int[4];
      while (true) {
        for (int i = 0; i < 4; i++) {
          if (skip[i] > 0) { skip[i]--; continue; }
          var s = new State();
          if (XInputGetStateEx(i, ref s) != 0) { was[i] = false; skip[i] = 30; continue; }
          bool down = (s.Gamepad.Buttons & 0x0400) != 0;
          if (down && !was[i]) { Console.Out.WriteLine("! guide"); Console.Out.Flush(); }
          was[i] = down;
        }
        Thread.Sleep(60);
      }
    });
    t.IsBackground = true;
    t.Start();
  }

  static IAudioEndpointVolume Endpoint() {
    var e = (IMMDeviceEnumerator)new MMDeviceEnumerator();
    IMMDevice d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d));
    IAudioEndpointVolume v; var id = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(d.Activate(ref id, 23, 0, out v));
    return v;
  }
  public static string Volume(string cmd, float value) {
    var v = Endpoint();
    if (cmd == "set") v.SetMasterVolumeLevelScalar(Math.Max(0f, Math.Min(1f, value)), Guid.Empty);
    if (cmd == "mute") { bool m; v.GetMute(out m); v.SetMute(!m, Guid.Empty); }
    float level; bool muted;
    v.GetMasterVolumeLevelScalar(out level); v.GetMute(out muted);
    return Math.Round(level * 100) + " " + (muted ? 1 : 0);
  }
}

[StructLayout(LayoutKind.Sequential)] public struct PropKey { public Guid fmt; public int pid; }
[StructLayout(LayoutKind.Sequential)] public struct PropVar { public ushort vt; public ushort r1; public ushort r2; public ushort r3; public IntPtr p; public IntPtr p2; }
[Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore { int GetCount(out int c); int GetAt(int i, out PropKey k); int GetValue(ref PropKey k, out PropVar v); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice2 {
  int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  int OpenPropertyStore(int access, out IPropertyStore s);
  int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection { int GetCount(out int c); int Item(int i, out IMMDevice2 d); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator2 { int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection c); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice2 d); }
// IPolicyConfig (Windows 10 et 11) : interface non documentée utilisée par l'Explorateur pour changer la sortie par défaut.
[Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j();
  int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role); }
[ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigClient { }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 { int a(); int b(); int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { int GetCount(out int c); int GetSession(int i, out IAudioSessionControl2 s); }
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j(); int k();
  int GetProcessId(out uint pid); }
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume { int SetMasterVolume(float v, ref Guid c); int GetMasterVolume(out float v);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }

public static class AppJeuxAudio {
  static PropKey FriendlyName = new PropKey { fmt = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
  static string Name(IMMDevice2 d) {
    IPropertyStore s; if (d.OpenPropertyStore(0, out s) != 0) return "";
    PropVar v; var k = FriendlyName; if (s.GetValue(ref k, out v) != 0 || v.vt != 31) return "";
    return Marshal.PtrToStringUni(v.p);
  }
  static IEnumerable<IMMDevice2> Outputs() {
    var e = (IMMDeviceEnumerator2)new MMDeviceEnumerator();
    IMMDeviceCollection c; Marshal.ThrowExceptionForHR(e.EnumAudioEndpoints(0, 1, out c));
    int n; c.GetCount(out n);
    for (int i = 0; i < n; i++) { IMMDevice2 d; if (c.Item(i, out d) == 0) yield return d; }
  }
  // Sorties actives : « id\tnom\t1 si par défaut » par ligne, en UTF-8 encodé base64 (noms accentués).
  public static string List() {
    var e = (IMMDeviceEnumerator2)new MMDeviceEnumerator();
    string def = ""; IMMDevice2 dd; if (e.GetDefaultAudioEndpoint(0, 1, out dd) == 0) dd.GetId(out def);
    var sb = new System.Text.StringBuilder();
    foreach (var d in Outputs()) { string id; d.GetId(out id); sb.Append(id).Append('\t').Append(Name(d)).Append('\t').Append(id == def ? "1" : "0").Append('\n'); }
    return Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(sb.ToString()));
  }
  public static string SetDefault(string id) {
    var p = (IPolicyConfig)new PolicyConfigClient();
    for (int role = 0; role < 3; role++) Marshal.ThrowExceptionForHR(p.SetDefaultEndpoint(id, role));
    return "ok";
  }
  // Flux audio coupés par AppJeux : seuls ceux-là sont rétablis (un jeu coupé par l'utilisateur le reste).
  static List<ISimpleAudioVolume> mutedByUs = new List<ISimpleAudioVolume>();

  // mute = true : coupe les flux encore audibles des programmes donnés et les retient ; renvoie leur nombre.
  // mute = false : rétablit les flux retenus (les identifiants de programmes sont alors ignorés).
  public static int Mute(int[] pids, bool mute) {
    var ctx = Guid.Empty;
    if (!mute) {
      int restored = 0;
      foreach (var v in mutedByUs) { try { if (v.SetMute(false, ref ctx) == 0) restored++; } catch { } }
      mutedByUs.Clear();
      return restored;
    }
    var set = new HashSet<uint>(); foreach (var p in pids) set.Add((uint)p);
    int count = 0; var iid = typeof(IAudioSessionManager2).GUID;
    foreach (var d in Outputs()) {
      object o; if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) continue;
      IAudioSessionEnumerator en; if (((IAudioSessionManager2)o).GetSessionEnumerator(out en) != 0) continue;
      int n; en.GetCount(out n);
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 s; if (en.GetSession(i, out s) != 0) continue;
        uint pid; if (s.GetProcessId(out pid) != 0 || !set.Contains(pid)) continue;
        var v = (ISimpleAudioVolume)s; bool already;
        if (v.GetMute(out already) != 0 || already) continue;
        if (v.SetMute(true, ref ctx) == 0) { mutedByUs.Add(v); count++; }
      }
    }
    return count;
  }

  // Rétablit le son de tous les flux de ces programmes (jeu resté muet après une partie interrompue).
  public static int Unmute(int[] pids) {
    var set = new HashSet<uint>(); foreach (var p in pids) set.Add((uint)p);
    int count = 0; var iid = typeof(IAudioSessionManager2).GUID; var ctx = Guid.Empty;
    foreach (var d in Outputs()) {
      object o; if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) continue;
      IAudioSessionEnumerator en; if (((IAudioSessionManager2)o).GetSessionEnumerator(out en) != 0) continue;
      int n; en.GetCount(out n);
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 s; if (en.GetSession(i, out s) != 0) continue;
        uint pid; if (s.GetProcessId(out pid) != 0 || !set.Contains(pid)) continue;
        bool m; var v = (ISimpleAudioVolume)s;
        if (v.GetMute(out m) == 0 && m && v.SetMute(false, ref ctx) == 0) count++;
      }
    }
    return count;
  }

  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder text, int max);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, uint attribute, out int value, int size);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L; public int T; public int R; public int B; }

  // Fenêtre principale visible du jeu, jamais un processus étranger, une fenêtre cachée ou une boîte modale.
  public static string LaunchWindow(int[] pids) {
    var set = new HashSet<uint>(); foreach (var p in pids) set.Add((uint)p);
    IntPtr best = IntPtr.Zero; long bestArea = 0; uint bestPid = 0; Rect bestRect = new Rect();
    var foreground = GetForegroundWindow(); uint fgPid; GetWindowThreadProcessId(foreground, out fgPid);
    bool dialog = set.Contains(fgPid) && GetWindow(foreground, 4) != IntPtr.Zero;
    EnumWindows((h, _) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (!set.Contains(pid) || !IsWindowVisible(h) || IsIconic(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      int cloaked; if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      Rect r; if (!GetWindowRect(h, out r)) return true;
      long area = (long)(r.R - r.L) * (r.B - r.T);
      if (area > bestArea) { bestArea = area; best = h; bestPid = pid; bestRect = r; }
      return true;
    }, IntPtr.Zero);
    if (best == IntPtr.Zero) return "none";
    var title = new System.Text.StringBuilder(2048); GetWindowText(best, title, title.Capacity);
    string line = best.ToInt64() + "\t" + bestPid + "\t" + (bestRect.R-bestRect.L) + "\t" + (bestRect.B-bestRect.T) + "\t" + (foreground == best ? "1" : "0") + "\t" + (dialog || IsHungAppWindow(best) ? "1" : "0") + "\t" + title;
    return Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(line));
  }

  // Met au premier plan la plus grande fenêtre principale des programmes donnés (le jeu), même si
  // d'autres fenêtres étaient devant. Renvoie « ok », ou « none » si le jeu n'a pas de fenêtre visible.
  public static string Focus(int[] pids) {
    var set = new HashSet<uint>(); foreach (var p in pids) set.Add((uint)p);
    IntPtr best = IntPtr.Zero; long bestArea = -1;
    EnumWindows((h, _) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (!set.Contains(pid) || !IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
      Rect r; GetWindowRect(h, out r); long area = (long)(r.R - r.L) * (r.B - r.T);
      if (area <= 0) return true;
      if (area > bestArea) { bestArea = area; best = h; }
      return true;
    }, IntPtr.Zero);
    if (best == IntPtr.Zero) return "none";
    if (IsIconic(best)) ShowWindow(best, 9);
    // Simple demande de premier plan, sans forcer : aucune attache à la saisie d'un autre programme ni passage
    // « toujours devant » (ces manipulations coïncidaient avec des blocages du PC sur des jeux en plein écran).
    // Windows peut la refuser : le jeu reste alors derrière la dernière fenêtre utilisée.
    bool ok = SetForegroundWindow(best); BringWindowToTop(best);
    return ok ? "ok" : "refuse";
  }

  // Vérifié au moment de la commande native : un Alt+Tab ou un retour au launcher annule la prise de focus.
  public static string LaunchFocus(int[] pids, long transition) {
    if (GetForegroundWindow().ToInt64() != transition) return "refuse";
    return Focus(pids);
  }

  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, System.Text.StringBuilder name, ref int size);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

  // Programmes en cours : « pid\tnom\tchemin » par ligne, en UTF-8 encodé base64. Bien plus léger qu'un
  // PowerShell lancé à chaque fois, et le chemin des programmes lancés en administrateur reste lisible.
  public static string Processes() {
    var sb = new System.Text.StringBuilder();
    foreach (var p in System.Diagnostics.Process.GetProcesses()) {
      string path = "";
      IntPtr h = OpenProcess(0x1000, false, p.Id);
      if (h != IntPtr.Zero) {
        var b = new System.Text.StringBuilder(1024); int n = b.Capacity;
        if (QueryFullProcessImageName(h, 0, b, ref n)) path = b.ToString();
        CloseHandle(h);
      }
      sb.Append(p.Id).Append('\t').Append(p.ProcessName).Append('\t').Append(path).Append('\n');
      p.Dispose();
    }
    return Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(sb.ToString()));
  }
}

// Statistiques de l'overlay en jeu : compteurs de performance de Windows (ceux du Gestionnaire des tâches),
// lus une fois par seconde sur un thread à part, seulement entre Start et Stop. Last renvoie la dernière mesure.
public static class AppJeuxStats {
  static readonly object gate = new object();
  static Timer timer;
  static volatile string last = "";
  static int ticks;
  static PerformanceCounter cpu;
  // GPU : toutes les instances lues d'un seul appel (ReadCategory), bien moins coûteux qu'un compteur par
  // moteur ; l'utilisation se calcule entre deux relevés successifs.
  static Dictionary<string, CounterSample> prevGpu = new Dictionary<string, CounterSample>();
  static int[] watch = new int[0];
  static Dictionary<int, TimeSpan> prevCpu = new Dictionary<int, TimeSpan>();
  static DateTime prevAt = DateTime.UtcNow;

  public static string Start() {
    lock (gate) { if (timer == null) { ticks = 0; timer = new Timer(_ => Sample(), null, 0, 1000); } }
    return "ok";
  }

  public static string Stop() {
    lock (gate) {
      if (timer != null) { timer.Dispose(); timer = null; }
      prevGpu.Clear();
      if (cpu != null) { cpu.Dispose(); cpu = null; }
      prevCpu.Clear(); last = "";
    }
    return "ok";
  }

  public static string Watch(int[] pids) { watch = pids; return "ok"; }
  public static string Last() { return last == "" ? "none" : last; }

  static float Read(PerformanceCounter c) { try { return c.NextValue(); } catch { return 0; } }

  static InstanceDataCollection Read(string category, string counter) {
    try { return new PerformanceCounterCategory(category).ReadCategory()[counter]; } catch { return null; }
  }

  static void Sample() {
    lock (gate) {
      if (timer == null) return;
      try {
        if (cpu == null) {
          // « % Processor Utility » : la valeur du Gestionnaire des tâches (tient compte de la fréquence).
          try { cpu = new PerformanceCounter("Processor Information", "% Processor Utility", "_Total", true); cpu.NextValue(); }
          catch { try { cpu = new PerformanceCounter("Processor", "% Processor Time", "_Total", true); cpu.NextValue(); } catch { cpu = null; } }
        }
        ticks++;
        float cpuAll = cpu != null ? Math.Min(100f, Read(cpu)) : -1;
        var prefixes = new List<string>();
        foreach (var p in watch) prefixes.Add("pid_" + p + "_");
        float gpuAll = 0, gpuGame = 0;
        var engines = Read("GPU Engine", "Utilization Percentage");
        var nextGpu = new Dictionary<string, CounterSample>();
        if (engines != null) foreach (InstanceData d in engines.Values) {
          if (!d.InstanceName.EndsWith("engtype_3D")) continue;
          var sample = d.Sample; CounterSample before;
          nextGpu[d.InstanceName] = sample;
          if (!prevGpu.TryGetValue(d.InstanceName, out before)) continue;
          float v = CounterSample.Calculate(before, sample);
          gpuAll += v;
          foreach (var p in prefixes) if (d.InstanceName.StartsWith(p)) { gpuGame += v; break; }
        }
        prevGpu = nextGpu;
        double vramUsed = 0;
        var memory = Read("GPU Adapter Memory", "Dedicated Usage");
        if (memory != null) foreach (InstanceData d in memory.Values) vramUsed += d.RawValue;
        var now = DateTime.UtcNow;
        double cpuMs = 0; long ram = 0;
        var seen = new Dictionary<int, TimeSpan>();
        foreach (var pid in watch) {
          try {
            using (var pr = Process.GetProcessById(pid)) {
              var t = pr.TotalProcessorTime; ram += pr.WorkingSet64; seen[pid] = t;
              TimeSpan before; if (prevCpu.TryGetValue(pid, out before)) cpuMs += (t - before).TotalMilliseconds;
            }
          } catch { }
        }
        double elapsed = (now - prevAt).TotalMilliseconds;
        prevCpu = seen; prevAt = now;
        double cpuGame = elapsed > 0 ? Math.Min(100, cpuMs / elapsed / Environment.ProcessorCount * 100) : 0;
        last = string.Format(CultureInfo.InvariantCulture, "{0:0.#} {1:0.#} {2:0} {3:0.#} {4} {5:0.#}", cpuAll, Math.Min(100f, gpuAll), vramUsed, cpuGame, ram, Math.Min(100f, gpuGame));
      } catch { }
    }
  }
}
"@
[AppJeuxPad]::WatchGuide()
[Console]::Out.WriteLine('= pret')
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $parts = $line.Split(' ')
  $id = $parts[0]
  $p = @($parts | Select-Object -Skip 1)
  try {
    switch ($p[0]) {
      'r' { $out = 'ok ' + [AppJeuxPad]::Rumble([uint16]$p[1], [uint16]$p[2], [int]$p[3]) }
      'b' { $out = [AppJeuxPad]::BatteryInfo() }
      'v' { $out = [AppJeuxPad]::Volume($p[1], [float]::Parse($p[2], [Globalization.CultureInfo]::InvariantCulture)) }
      'o' { $out = [AppJeuxAudio]::List() }
      'd' { $out = [AppJeuxAudio]::SetDefault($p[1]) }
      'm' { $out = 'ok ' + [AppJeuxAudio]::Mute([int[]]($p[2].Split(',')), $p[1] -eq '1') }
      'f' { $out = [AppJeuxAudio]::Focus([int[]]($p[1].Split(','))) }
      'lw' { $out = [AppJeuxAudio]::LaunchWindow([int[]]($p[1].Split(','))) }
      'lf' { $out = [AppJeuxAudio]::LaunchFocus([int[]]($p[1].Split(',')), [long]$p[2]) }
      'u' { $out = 'ok ' + [AppJeuxAudio]::Unmute([int[]]($p[1].Split(','))) }
      'p' { $out = [AppJeuxAudio]::Processes() }
      'st' { $out = [AppJeuxStats]::Start() }
      'sx' { $out = [AppJeuxStats]::Stop() }
      'sw' { $out = [AppJeuxStats]::Watch([int[]]($p[1].Split(','))) }
      'sq' { $out = [AppJeuxStats]::Last() }
      'w' {
        $pr = $null; try { $pr = [Diagnostics.Process]::GetProcessById([int]$p[1]) } catch { }
        if ($pr -eq $null -or $pr.HasExited) { $out = 'gone' } else { $out = 'ok ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pr.MainWindowTitle)) }
      }
      'c' {
        $pr = $null; try { $pr = [Diagnostics.Process]::GetProcessById([int]$p[1]) } catch { }
        if ($pr -ne $null -and $pr.CloseMainWindow()) { $out = 'ok' } else { $out = 'non' }
      }
      default { $out = 'erreur' }
    }
  } catch { $out = 'erreur' }
  [Console]::Out.WriteLine('= ' + $id + ' ' + $out)
}
`

let proc: ChildProcessWithoutNullStreams | null = null
let ready: Promise<boolean> | null = null
/** Commandes en attente de réponse, par numéro. */
const waiting = new Map<number, (line: string) => void>()
let nextId = 1
let onGuide: () => void = () => undefined

/** Appelé à chaque appui sur le bouton Xbox d'une manette. */
export function onGuideButton(cb: () => void): void {
  onGuide = cb
}

function start(): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false)
  if (ready) return ready
  ready = new Promise((resolve) => {
    const file = join(app.getPath('userData'), 'xinput.ps1')
    writeFileSync(file, SCRIPT, 'utf8')
    proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], { windowsHide: true })
    let buffer = ''
    proc.stdout.on('data', (d: Buffer) => {
      buffer += d.toString()
      let i
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i).trim()
        buffer = buffer.slice(i + 1)
        if (line === '! guide') onGuide()
        else if (line === '= pret') resolve(true)
        else if (line.startsWith('= ')) {
          const m = line.match(/^= (\d+) ?(.*)$/)
          const done = m ? waiting.get(+m[1]) : undefined
          if (m && done) {
            waiting.delete(+m[1])
            done(m[2])
          }
        }
      }
    })
    const fail = () => {
      proc = null
      ready = null
      resolve(false)
      for (const done of waiting.values()) done('erreur')
      waiting.clear()
    }
    proc.on('exit', fail)
    proc.on('error', fail)
  })
  return ready
}

/** Lance le processus d'aide dès le démarrage, pour surveiller le bouton Xbox. */
export function startPadHelper(): void {
  void start()
}

async function command(line: string): Promise<string> {
  if (!(await start()) || !proc) return 'erreur'
  return new Promise((resolve) => {
    const id = nextId++
    const timer = setTimeout(() => {
      waiting.delete(id)
      resolve('erreur')
    }, 4000)
    waiting.set(id, (out) => {
      clearTimeout(timer)
      resolve(out)
    })
    proc!.stdin.write(`${id} ${line}\n`)
  })
}

/** Fait vibrer les manettes XInput branchées ; renvoie leur nombre (0 si aucune). */
export async function xinputRumble(ms: number, strength: number): Promise<number> {
  const left = Math.round(Math.min(1, Math.max(0, strength)) * 65535)
  const r = await command(`r ${left} ${Math.round(left * 0.8)} ${Math.round(ms)}`)
  return r.startsWith('ok ') ? parseInt(r.slice(3), 10) || 0 : 0
}

/** Batterie de la première manette Xbox : type (1 filaire, 2 piles, 3 batterie) et niveau 0–3. */
export async function xinputBattery(): Promise<{ type: number; level: number } | null> {
  const r = await command('b')
  const m = r.match(/^(\d+) (\d+)$/)
  return m && m[1] !== '0' ? { type: +m[1], level: +m[2] } : null
}

/** Volume principal de Windows (0–100) ; `set` le règle, `mute` bascule la sourdine. */
export async function systemVolume(cmd: 'get' | 'set' | 'mute', value = 0): Promise<{ level: number; muted: boolean } | null> {
  const r = await command(`v ${cmd} ${(value / 100).toFixed(3)}`)
  const m = r.match(/^(\d+) ([01])$/)
  return m ? { level: +m[1], muted: m[2] === '1' } : null
}

export function stopXInput(): void {
  proc?.kill()
  proc = null
  ready = null
}

export interface AudioOutput {
  id: string
  name: string
  isDefault: boolean
}

/** Sorties audio actives de Windows (haut-parleurs, casques, écrans…), la sortie par défaut marquée. */
export async function audioOutputs(): Promise<AudioOutput[]> {
  const r = await command('o')
  if (r === 'erreur') return []
  return Buffer.from(r, 'base64')
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [id, name, def] = line.split('\t')
      return { id, name: name || id, isDefault: def === '1' }
    })
}

/** Identifiant d'un périphérique audio Windows, ex. {0.0.0.00000000}.{efba2e65-…}. */
export const isAudioDeviceId = (id: string) => /^\{[0-9.]+\}\.\{[0-9a-f-]{36}\}$/i.test(id)

/** Choisit la sortie audio par défaut de Windows (pour tous les usages). */
export async function setAudioOutput(id: string): Promise<boolean> {
  if (!isAudioDeviceId(id)) throw new Error('Sortie audio inconnue')
  return (await command(`d ${id}`)) === 'ok'
}

const pidList = (pids: number[]) => pids.filter((p) => Number.isInteger(p) && p > 0).join(',')

/**
 * Coupe le son de ces programmes seulement (flux encore audibles), ou rétablit ceux qu'AppJeux a coupés.
 * Renvoie le nombre de flux audio touchés.
 */
export async function muteProcesses(pids: number[], mute: boolean): Promise<number> {
  const list = pidList(pids)
  if (mute && !list) return 0
  const r = await command(mute ? `m 1 ${list}` : 'm 0 0')
  return r.startsWith('ok ') ? parseInt(r.slice(3), 10) || 0 : 0
}

/** Programmes en cours lus par le processus d'aide ; null s'il est indisponible. */
export async function helperProcesses(): Promise<ProcessInfo[] | null> {
  const r = await command('p')
  if (r === 'erreur' || !r) return null
  return Buffer.from(r, 'base64')
    .toString('utf8')
    .split('\n')
    .filter(Boolean)
    .map((row) => {
      const [pid, name, path] = row.split('\t')
      // Même forme que Win32_Process : nom avec son extension, chemin absent s'il est illisible.
      return { ProcessId: +pid, Name: path ? basename(path) : name + '.exe', ExecutablePath: path || null }
    })
}

/** Remet au premier plan la fenêtre principale de ces programmes (le jeu), devant les autres fenêtres. */
export async function focusProcesses(pids: number[]): Promise<boolean> {
  const list = pidList(pids)
  return !!list && (await command(`f ${list}`)) === 'ok'
}

/** Passage au jeu seulement si l'écran de lancement est toujours au premier plan à cet instant. */
export async function focusLaunchGame(pids: number[], transitionHandle: string): Promise<boolean> {
  const list = pidList(pids)
  return !!list && /^\d+$/.test(transitionHandle) && (await command(`lf ${list} ${transitionHandle}`)) === 'ok'
}

/** Sonde de transition : le helper persistant évite de relancer PowerShell à chaque image. */
export async function launchGameWindow(pids: number[]): Promise<LaunchGameWindow | null> {
  const list = pidList(pids)
  if (!list) return null
  const value = await command(`lw ${list}`)
  if (value === 'none' || value === 'erreur') return null
  const [handle, pid, width, height, foreground, blocked, ...title] = Buffer.from(value, 'base64').toString('utf8').split('\t')
  if (!/^\d+$/.test(handle) || !pids.includes(+pid) || !Number.isFinite(+width) || !Number.isFinite(+height)) return null
  return { handle, pid: +pid, width: +width, height: +height, foreground: foreground === '1', blocked: blocked === '1', title: title.join('\t') }
}

export interface LiveStats {
  /** Processeur et GPU (moteurs 3D), en % ; cpu vaut -1 si le compteur est indisponible. */
  cpu: number
  gpu: number
  /** Mémoire vidéo dédiée utilisée, en octets. */
  vram: number
  /** Part du jeu suivi (programmes donnés par statsWatch). */
  gameCpu: number
  gameRam: number
  gameGpu: number
}

/** Démarre (ou arrête) la mesure en continu des statistiques de l'overlay dans le processus d'aide. */
export async function statsRunning(on: boolean): Promise<boolean> {
  return (await command(on ? 'st' : 'sx')) === 'ok'
}

/** Programmes du jeu dont la part de processeur, de mémoire et de GPU est mesurée. */
export async function statsWatch(pids: number[]): Promise<void> {
  await command(`sw ${pidList(pids) || '0'}`)
}

/** Dernière mesure (une par seconde), ou null tant qu'aucune n'est prête. */
export async function statsQuery(): Promise<LiveStats | null> {
  const r = await command('sq')
  const n = r.split(' ').map(Number)
  if (n.length !== 6 || n.some((x) => !Number.isFinite(x))) return null
  return { cpu: n[0], gpu: n[1], vram: n[2], gameCpu: n[3], gameRam: n[4], gameGpu: n[5] }
}

/** Rétablit le son de tous les flux de ces programmes ; renvoie le nombre de flux rétablis. */
export async function unmuteProcesses(pids: number[]): Promise<number> {
  const list = pidList(pids)
  if (!list) return 0
  const r = await command(`u ${list}`)
  return r.startsWith('ok ') ? parseInt(r.slice(3), 10) || 0 : 0
}

/**
 * Titre de la fenêtre principale d'un programme : `gone` s'il ne tourne plus, null si la lecture a échoué.
 * Par le processus d'aide (pas un nouveau PowerShell toutes les 5 s), sinon par un PowerShell ponctuel.
 */
export async function windowTitle(pid: number): Promise<{ title: string } | 'gone' | null> {
  if (!Number.isInteger(pid) || pid <= 0) return 'gone'
  let r = await command(`w ${pid}`)
  if (r === 'erreur') {
    r = await powershell(`$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { 'ok ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($p.MainWindowTitle)) } else { 'gone' }`)
      .then((out) => out.trim())
      .catch(() => 'erreur')
  }
  if (r === 'gone') return 'gone'
  if (r === 'ok' || r.startsWith('ok ')) return { title: Buffer.from(r.slice(3), 'base64').toString('utf8') }
  return null
}

/** Demande à un programme de fermer sa fenêtre principale, comme le bouton ✕ (jamais de fermeture forcée). */
export async function closeMainWindow(pid: number): Promise<boolean> {
  if (!Number.isInteger(pid) || pid <= 0) return false
  const r = await command(`c ${pid}`)
  if (r !== 'erreur') return r === 'ok'
  return powershell(`$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.CloseMainWindow()) { 'ok' }`)
    .then((out) => out.trim() === 'ok')
    .catch(() => false)
}

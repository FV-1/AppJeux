using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using Microsoft.Win32;

namespace AppJeuxInstallation
{
    static class Installer
    {
        public const string ExeName = "AppJeux.exe";

        public static string Version
        {
            get
            {
                var v = Assembly.GetExecutingAssembly().GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "";
                return v.Split('+')[0];
            }
        }

        public static long ExpectedSize
        {
            get
            {
                var raw = Assembly.GetExecutingAssembly().GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "InstalledSize")?.Value;
                return long.TryParse(raw, out var size) && size > 0 ? size : 400L * 1024 * 1024;
            }
        }

        public static string DefaultFolder =>
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "AppJeux");

        public static (string folder, bool allUsers)? Existing()
        {
            var places = new[]
            {
                (Registry.CurrentUser, @"Software\Microsoft\Windows\CurrentVersion\Uninstall", false),
                (Registry.LocalMachine, @"Software\Microsoft\Windows\CurrentVersion\Uninstall", true),
                (Registry.LocalMachine, @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall", true)
            };
            foreach (var (hive, path, allUsers) in places)
            {
                using (var root = hive.OpenSubKey(path))
                {
                    if (root == null) continue;
                    foreach (var name in root.GetSubKeyNames())
                    {
                        using (var key = root.OpenSubKey(name))
                        {
                            var display = key?.GetValue("DisplayName") as string;
                            if (display == null || !display.StartsWith("AppJeux", StringComparison.OrdinalIgnoreCase)) continue;
                            var folder = FolderOf(key.GetValue("InstallLocation") as string) ?? FolderOf(key.GetValue("DisplayIcon") as string) ?? FolderOf(key.GetValue("UninstallString") as string);
                            if (folder != null) return (folder, allUsers);
                        }
                    }
                }
            }
            return null;
        }

        static string FolderOf(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            var text = value.Trim();
            if (text.StartsWith("\"")) text = text.Substring(1, Math.Max(0, text.IndexOf('"', 1) - 1));
            else
            {
                var exe = text.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
                if (exe > 0) text = text.Substring(0, exe + 4);
            }
            text = text.Split(',')[0].Trim();
            var folder = text.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? Path.GetDirectoryName(text) : text;
            return !string.IsNullOrEmpty(folder) && File.Exists(Path.Combine(folder, ExeName)) ? folder : null;
        }

        public static string ExtractPayload()
        {
            using (var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("setup.exe"))
            {
                if (payload == null) throw new InvalidOperationException("Ce fichier ne contient pas AppJeux. Télécharge l'installateur complet depuis la page GitHub d'AppJeux.");
                var dir = Path.Combine(Path.GetTempPath(), "AppJeux-Installation-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(dir);
                var path = Path.Combine(dir, "AppJeux-Setup.exe");
                using (var file = File.Create(path)) payload.CopyTo(file);
                return path;
            }
        }

        public static void Cleanup(string setup)
        {
            try { if (setup != null) Directory.Delete(Path.GetDirectoryName(setup), true); } catch { }
        }

        public static int RunSetup(string setup, string folder, bool allUsers)
        {
            var args = (allUsers ? "/S /allusers" : "/S /currentuser") + " /D=" + folder;
            var info = allUsers
                ? new ProcessStartInfo(setup, args) { UseShellExecute = true, Verb = "runas" }
                : new ProcessStartInfo(setup, args) { UseShellExecute = false, CreateNoWindow = true };
            try
            {
                using (var process = Process.Start(info))
                {
                    process.WaitForExit();
                    return process.ExitCode;
                }
            }
            catch (System.ComponentModel.Win32Exception error) when (error.NativeErrorCode == 1223)
            {
                throw new InvalidOperationException("AppJeux est installé pour tous les utilisateurs : Windows doit autoriser la mise à jour. Réessaie et accepte la demande d'autorisation.");
            }
        }

        public static long FolderSize(string folder)
        {
            try
            {
                return Directory.Exists(folder) ? new DirectoryInfo(folder).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) : 0;
            }
            catch
            {
                return 0;
            }
        }

        public static void ApplyDesktopShortcut(string folder, bool wanted)
        {
            var link = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "AppJeux.lnk");
            var shared = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory), "AppJeux.lnk");
            if (!wanted)
            {
                foreach (var file in new[] { link, shared })
                {
                    try { if (File.Exists(file)) File.Delete(file); } catch { }
                }
                return;
            }
            if (File.Exists(link) || File.Exists(shared)) return;
            var type = Type.GetTypeFromProgID("WScript.Shell");
            if (type == null) return;
            var shell = Activator.CreateInstance(type);
            var shortcut = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { link });
            var kind = shortcut.GetType();
            var exe = Path.Combine(folder, ExeName);
            kind.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { exe });
            kind.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { folder });
            kind.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { exe + ",0" });
            kind.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
        }

        public static void WriteChoices(bool padStartup)
        {
            if (!padStartup) return;
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "AppJeux");
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, "installation.json"), "{\"padStartup\":true}");
        }

        public static void Launch(string folder)
        {
            Process.Start(new ProcessStartInfo(Path.Combine(folder, ExeName)) { UseShellExecute = true, WorkingDirectory = folder });
        }

        public static void Open(string url)
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
    }
}

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows.Forms;

// The installer contains the exact portable ZIP. It never runs an installer
// from the network, writes HKLM or merges files into an existing version.
internal static class Setup
{
    private static readonly bool Chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    private static string T(string zh, string en) { return Chinese ? zh : en; }
    private static readonly string Title = "MARX " + Package.Version;
    private static readonly string Destination = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Programs", "MARX", Package.Version);

    private static void Unpack(string destination, IProgress<int> progress)
    {
        destination = Path.GetFullPath(destination);
        if (Directory.Exists(destination) || File.Exists(destination))
            throw new IOException(T("目录已存在，请先备份并移走该目录。", "The directory already exists. Back it up and move it first."));
        string parent = Path.GetDirectoryName(destination);
        string stage = Path.Combine(parent, Path.GetRandomFileName());
        if (Directory.Exists(stage) || File.Exists(stage)) throw new IOException();
        using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("MARX.zip"))
        using (SHA256 sha = SHA256.Create())
        {
            if (BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "") != Package.Hash)
                throw new InvalidDataException(T("安装包校验失败，请重新下载。", "The package is damaged. Please download it again."));
            stream.Position = 0;
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
            {
                Directory.CreateDirectory(stage);
                try
                {
                    int i = 0;
                    var created = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    foreach (var entry in zip.Entries)
                    {
                        string path = Path.GetFullPath(Path.Combine(stage, entry.FullName));
                        if (!path.StartsWith(stage + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
                            || entry.FullName.Contains(":") || entry.Name.Length == 0)
                            throw new InvalidDataException();
                        string directory = Path.GetDirectoryName(path);
                        if (created.Add(directory)) Directory.CreateDirectory(directory);
                        using (var input = entry.Open())
                        using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        {
                            input.CopyTo(output);
                            if (output.Length != entry.Length) throw new InvalidDataException();
                        }
                        if (++i % 200 == 0 && progress != null) progress.Report(i * 100 / zip.Entries.Count);
                    }
                    Directory.Move(stage, destination);
                }
                catch
                {
                    // Only remove the randomly named, not-yet-published staging directory.
                    if (Directory.Exists(stage) && Path.GetDirectoryName(stage) == parent &&
                        (File.GetAttributes(stage) & FileAttributes.ReparsePoint) == 0)
                        Directory.Delete(stage, true);
                    throw;
                }
            }
        }
    }

    private static bool AddShortcut()
    {
        try
        {
            string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            string link = Path.Combine(programs, Title + ".lnk");
            if (programs.Length == 0 || File.Exists(link)) return false;
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic shortcut = shell.CreateShortcut(link);
            shortcut.TargetPath = Path.Combine(Destination, "MARX.exe");
            shortcut.WorkingDirectory = Destination;
            shortcut.Save();
            return File.Exists(link);
        }
        catch (Exception) { return false; } // Shortcut creation can be disabled by Group Policy.
    }

    [STAThread]
    private static int Main(string[] args)
    {
        // Non-interactive smoke test: no shortcuts, profile access or automatic launch.
        if (args.Length != 0)
        {
            if (args.Length != 2 || args[0] != "--extract") return 2;
            try { Unpack(args[1], null); return 0; }
            catch (Exception) { return 1; }
        }
        Application.EnableVisualStyles();
        string confirm = T("仅为当前用户安装，约需 1 GB 可用空间。将创建开始菜单快捷方式。",
            "Install for this user and add a Start menu shortcut. Allow about 1 GB of disk space.")
            + "\n\n" + Destination + "\n\n" +
            T("不同版本分别保存个人资料。继续安装吗？", "Each version has a separate profile. Continue?");
        if (MessageBox.Show(confirm, Title, MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK)
            return 0;
        int exitCode = 1;
        using (var form = new Form {
            Text = Title, ClientSize = new Size(420, 95), StartPosition = FormStartPosition.CenterScreen,
            ControlBox = false, FormBorderStyle = FormBorderStyle.FixedDialog, AutoScaleMode = AutoScaleMode.Dpi,
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath)
        })
        {
            var bar = new ProgressBar { Left = 20, Top = 52, Width = 380, Height = 14 };
            form.Controls.Add(new Label { Left = 20, Top = 20, AutoSize = true,
                Text = T("正在校验并解压程序，请稍候…", "Verifying and unpacking MARX…") });
            form.Controls.Add(bar);
            form.Shown += async delegate {
                try
                {
                    var progress = new Progress<int>(value => bar.Value = value);
                    await Task.Run(() => Unpack(Destination, progress));
                    bar.Value = 100;
                    bool linked = AddShortcut();
                    exitCode = 0;
                    string message = linked
                        ? T("已安装。可在开始菜单打开 ", "Installed. Open from the Start menu as ") + Title
                        : T("已安装。未创建快捷方式，请从安装目录打开 MARX.exe。",
                            "Installed without a shortcut. Open MARX.exe in the installation folder.");
                    if (MessageBox.Show(form, message + "\n\n" + Destination + "\n\n" +
                        T("现在打开安装目录吗？", "Open the installation folder now?"),
                        Title, MessageBoxButtons.YesNo) == DialogResult.Yes)
                    {
                        try { Process.Start(new ProcessStartInfo(Destination) { UseShellExecute = true }); }
                        catch (Exception) {} // The user can still open the folder manually.
                    }
                }
                catch (Exception ex)
                {
                    MessageBox.Show(form, T("无法安装。也可下载便携版 ZIP。", "Installation failed. You can also use the portable ZIP.")
                        + "\n\n" + ex.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                finally { form.Close(); }
            };
            Application.Run(form);
        }
        return exitCode;
    }
}

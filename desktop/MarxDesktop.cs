using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class MarxDesktop : Form
{
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly Color Paper = Color.FromArgb(0xF8, 0xF5, 0xED);
    private static readonly Color DarkPaper = Color.FromArgb(0x19, 0x19, 0x18);
    private readonly TaskCompletionSource<Uri> ready = new TaskCompletionSource<Uri>();
    private readonly OpeningPage status = new OpeningPage();
    private readonly WebView2 view = new WebView2();
    private readonly System.Windows.Forms.Timer themeTimer = new System.Windows.Forms.Timer { Interval = 500 };
    private bool readingTheme;
    private Process service;
    private IntPtr job;
    private Uri origin;
    private bool stopping;

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool first;
        using (var guard = new Mutex(true, @"Local\MARX_Reading_Desktop", out first))
        {
            if (!first)
            {
                MessageBox.Show("MARX 已经在运行，请从任务栏打开。", "MARX");
                return;
            }
            try
            {
                Directory.SetCurrentDirectory(Root);
                using (var window = new MarxDesktop()) Application.Run(window);
            }
            catch (Exception)
            {
                MessageBox.Show("无法打开 MARX。请完整解压安装包，并检查 WebView2 运行时。", "MARX");
            }
            finally { guard.ReleaseMutex(); }
        }
    }

    private MarxDesktop()
    {
        Text = "MARX · 共读";
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Paper;
        status.Dock = DockStyle.Fill;
        status.BackColor = Paper;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Controls.Add(status);
        status.BringToFront();
        themeTimer.Tick += ReadTheme;
        Shown += Start;
    }

    // Size the top-level window in physical pixels. WebView2 tracks monitor
    // scale itself, so its page zoom stays independent of the Windows scale.
    private static Size WindowSize(int width, int height, int dpi, Rectangle area)
    {
        return new Size(Math.Min(area.Width, (width * dpi + 48) / 96),
                        Math.Min(area.Height, (height * dpi + 48) / 96));
    }

    protected override void OnLoad(EventArgs args)
    {
        int dpi;
        try { dpi = GetDpiForWindow(Handle); }
        catch (EntryPointNotFoundException) { using (var g = CreateGraphics()) dpi = (int)g.DpiX; }
        Rectangle area = Screen.FromHandle(Handle).WorkingArea;
        MinimumSize = WindowSize(650, 510, dpi, area);
        Size size = WindowSize(1250, 850, dpi, area);
        Bounds = new Rectangle(area.Left + (area.Width - size.Width) / 2,
                               area.Top + (area.Height - size.Height) / 2, size.Width, size.Height);
        base.OnLoad(args);
    }

    // This host also supports .NET Framework 4.6.2, before Form.DpiChanged.
    protected override void WndProc(ref Message message)
    {
        const int WM_DPICHANGED = 0x02E0;
        if (message.Msg == WM_DPICHANGED && message.LParam != IntPtr.Zero)
        {
            int dpi = (int)(message.WParam.ToInt64() & 0xffff);
            var r = (RECT)Marshal.PtrToStructure(message.LParam, typeof(RECT));
            var suggested = Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom);
            MinimumSize = WindowSize(650, 510, dpi, Screen.FromRectangle(suggested).WorkingArea);
            Bounds = suggested;
            message.Result = IntPtr.Zero;
            return;
        }
        base.WndProc(ref message);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")]
    private static extern int GetDpiForWindow(IntPtr hwnd);

    protected override void OnHandleCreated(EventArgs args)
    {
        base.OnHandleCreated(args);
        PaintFrame();
    }

    protected override void OnSystemColorsChanged(EventArgs args)
    {
        base.OnSystemColorsChanged(args);
        if (IsHandleCreated) PaintFrame();
    }

    private void PaintFrame()
    {
        const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20, DWMWA_BORDER_COLOR = 34,
                  DWMWA_CAPTION_COLOR = 35, DWMWA_TEXT_COLOR = 36, DWMWA_COLOR_DEFAULT = -1;
        bool dark = BackColor == DarkPaper;
        bool contrast = SystemInformation.HighContrast;
        int immersive = dark && !contrast ? 1 : 0;
        int paper = contrast ? DWMWA_COLOR_DEFAULT : ColorTranslator.ToWin32(BackColor);
        int ink = contrast ? DWMWA_COLOR_DEFAULT : ColorTranslator.ToWin32(
            dark ? Color.FromArgb(0xF2, 0xEE, 0xE4) : Color.FromArgb(0x24, 0x27, 0x22));
        // Unsupported attributes return a failing HRESULT and leave the OS frame intact.
        try
        {
            DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref immersive, sizeof(int));
            DwmSetWindowAttribute(Handle, DWMWA_CAPTION_COLOR, ref paper, sizeof(int));
            DwmSetWindowAttribute(Handle, DWMWA_BORDER_COLOR, ref paper, sizeof(int));
            DwmSetWindowAttribute(Handle, DWMWA_TEXT_COLOR, ref ink, sizeof(int));
        }
        catch (DllNotFoundException) {}
        catch (EntryPointNotFoundException) {}
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    // The local presenter sets this flag from its resolved palette, including
    // system mode. Read one boolean without exposing a web-to-native bridge.
    private async void ReadTheme(object sender, EventArgs args)
    {
        if (stopping || readingTheme || WindowState == FormWindowState.Minimized) return;
        readingTheme = true;
        try
        {
            var core = view.CoreWebView2;
            if (core == null || !Local(core.Source)) return;
            string dark = await core.ExecuteScriptAsync("document.body?.hasAttribute('data-ds-dark-theme')");
            if (stopping || !Local(core.Source) || (dark != "true" && dark != "false")) return;
            Color paper = dark == "true" ? DarkPaper : Paper;
            if (BackColor == paper) return;
            BackColor = paper;
            PaintFrame();
            view.DefaultBackgroundColor = paper;
        }
        catch (InvalidOperationException) {} // The page or controller may have closed.
        catch (COMException) {}
        finally { readingTheme = false; }
    }

    private static string NodeExecutable()
    {
        string bundled = Path.Combine(Root, @"runtime\node.exe");
        if (File.Exists(bundled)) return bundled;
        foreach (string raw in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'))
        {
            string directory = raw.Trim().Trim('"');
            if (!Path.IsPathRooted(directory)) continue;
            string candidate = Path.Combine(directory, "node.exe");
            if (File.Exists(candidate)) return candidate;
        }
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            @".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe");
    }

    // Consume only the trusted host's launch announcement. Never log login URLs.
    private void OnLine(object sender, DataReceivedEventArgs args)
    {
        if (args.Data == null || ready.Task.IsCompleted) return;
        var line = Regex.Replace(args.Data, @"\x1b\[[0-9;]*m", "");
        var match = Regex.Match(line, @"^\s*dsh web:\s*(http://127\.0\.0\.1:\d{1,5}/[^\s]*)");
        Uri target;
        if (match.Success && Uri.TryCreate(match.Groups[1].Value, UriKind.Absolute, out target)
            && target.Port > 0 && target.Host == "127.0.0.1" && target.UserInfo == "")
            ready.TrySetResult(target);
    }

    // Navigation can finish while the local presenter is still mounting.
    // Reveal the first usable screen, including first-run login and setup.
    private async void Reveal(CoreWebView2 core, ulong navigation)
    {
        const string readyScreen = "!document.querySelector('.mx-starting') && !!document.querySelector('.mx-prompt,button:enabled,input:not([type=hidden]),[contenteditable=true],[role=alert]')";
        var elapsed = Stopwatch.StartNew();
        try
        {
            while (status.Visible && elapsed.ElapsedMilliseconds < 3500)
            {
                if (stopping || navigation != currentNavigation || !Local(core.Source)) return;
                if (await core.ExecuteScriptAsync(readyScreen) == "true") break;
                await Task.Delay(80);
            }
        }
        catch (InvalidOperationException) {}
        catch (COMException) {}
        if (stopping || navigation != currentNavigation || !Local(core.Source)) return;
        status.Visible = false;
        themeTimer.Start();
        ReadTheme(this, EventArgs.Empty);
        view.Focus();
    }

    private ulong currentNavigation;

    private async void Start(object sender, EventArgs args)
    {
        string problem = "请安装 Microsoft Edge WebView2 运行时，并确保已完整解压 MARX 到可写文件夹。";
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Root, @".local-data\desktop"));
            if (stopping) return;
            await view.EnsureCoreWebView2Async(environment);
            if (stopping) return;
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.NavigationStarting += delegate(object o, CoreWebView2NavigationStartingEventArgs e) {
                if (Local(e.Uri)) { currentNavigation = e.NavigationId; return; }
                e.Cancel = true;
                if (e.IsUserInitiated && !e.IsRedirected) OpenReference(e.Uri);
            };
            core.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled = true;
                if (e.IsUserInitiated) OpenReference(e.Uri);
            };
            core.NavigationCompleted += delegate(object o, CoreWebView2NavigationCompletedEventArgs e) {
                if (stopping || e.NavigationId != currentNavigation ||
                    e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
                if (e.IsSuccess) Reveal(core, e.NavigationId);
                else
                {
                    themeTimer.Stop();
                    status.SetStage(0, "共读页面载入失败。请关闭窗口并重新启动 MARX。");
                    status.Visible = true;
                }
            };
            status.SetStage(2, "正在启动共读服务…");
            problem = "请检查 Node.js 版本、Harness 依赖和项目目录的写入权限。";
            string node = NodeExecutable();
            if (!File.Exists(node) || !File.Exists(Path.Combine(Root, "launch.mjs")))
                throw new FileNotFoundException();
            var info = new ProcessStartInfo(node, "launch.mjs --no-open") {
                UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Root,
                RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true
            };
            info.EnvironmentVariables["MARX_DESKTOP"] = "1";
            info.EnvironmentVariables["NO_COLOR"] = "1";
            var child = new Process { StartInfo = info, EnableRaisingEvents = true };
            child.OutputDataReceived += OnLine;
            child.ErrorDataReceived += OnLine;
            child.Exited += delegate {
                ready.TrySetResult(null);
                if (stopping || IsDisposed || !IsHandleCreated) return;
                try { BeginInvoke((Action)delegate {
                    if (!stopping) Fail("本地服务已停止，请检查运行依赖并重新启动。");
                }); } catch (InvalidOperationException) {}
            };
            if (!child.Start()) throw new InvalidOperationException();
            service = child;
            job = AttachJob(child);
            child.BeginOutputReadLine();
            child.BeginErrorReadLine();
            Task finished = await Task.WhenAny(ready.Task, Task.Delay(45000));
            if (stopping) return;
            if (finished != ready.Task) { Fail("本地服务启动超时。请重新启动 MARX。"); return; }
            var login = await ready.Task;
            if (login == null || child.HasExited) { Fail(problem); return; }
            origin = new Uri(login.GetLeftPart(UriPartial.Authority));
            status.SetStage(3, "正在打开共读页面…");
            core.Navigate(login.AbsoluteUri);
        }
        catch (Exception) { if (!stopping) Fail(problem); }
    }

    private bool Local(string address)
    {
        Uri url;
        return origin != null && Uri.TryCreate(address, UriKind.Absolute, out url)
            && url.Scheme == origin.Scheme && url.Host == origin.Host
            && url.Port == origin.Port && url.UserInfo == "";
    }

    private void OpenReference(string address)
    {
        Uri url;
        if (!Uri.TryCreate(address, UriKind.Absolute, out url) || url.Scheme != Uri.UriSchemeHttps
            || url.UserInfo != "" || url.IsLoopback || !url.IsDefaultPort
            || url.HostNameType != UriHostNameType.Dns) return;
        if (url.Host != "www.marxists.org" && url.Host != "marxists.org" &&
            MessageBox.Show(this, "用默认浏览器打开 " + url.IdnHost + "？", "MARX",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
        catch (Exception) { MessageBox.Show(this, "无法打开外部链接，请检查默认浏览器设置。", "MARX"); }
    }

    private void Fail(string message)
    {
        if (stopping) return;
        stopping = true;
        MessageBox.Show(this, message, "MARX", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        Close();
    }

    protected override void OnFormClosed(FormClosedEventArgs args)
    {
        stopping = true;
        themeTimer.Dispose();
        view.Dispose();
        if (service != null)
        {
            try { service.StandardInput.Close(); } catch (Exception) {}
            try { if (!service.WaitForExit(6000)) service.Kill(); } catch (Exception) {}
            service.Dispose();
        }
        if (job != IntPtr.Zero) CloseHandle(job);
        base.OnFormClosed(args);
    }

    // The unnamed job owns only this launch and its descendants. Closing the
    // handle also covers an abrupt desktop exit while a helper is still alive.
    private static IntPtr AttachJob(Process child)
    {
        IntPtr h = CreateJobObject(IntPtr.Zero, null);
        if (h == IntPtr.Zero) return h;
        // x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION, BasicLimitInformation.LimitFlags
        byte[] limits = new byte[144];
        BitConverter.GetBytes(0x2000).CopyTo(limits, 16);
        if (SetInformationJobObject(h, 9, limits, limits.Length) && AssignProcessToJobObject(h, child.Handle)) return h;
        CloseHandle(h);
        return IntPtr.Zero;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll")]
    private static extern bool SetInformationJobObject(IntPtr job, int kind, byte[] info, int size);
    [DllImport("kernel32.dll")]
    private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);
}

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class RiftWindow : Form
{
    const string Host = "app.riftfolio.invalid";
    const string Home = "https://" + Host + "/index.html";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    readonly WebView2 browser = new WebView2();
    readonly bool extended;
    NamedPipeServerStream pipe;
    StreamWriter outgoing;
    bool needsPermission, switching, closed;

    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool GetNamedPipeClientProcessId(Microsoft.Win32.SafeHandles.SafePipeHandle pipe, out uint pid);
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main(string[] args)
    {
        bool first;
        using (var instance = new Mutex(true, @"Local\Riftfolio.App", out first))
        {
            if (!first) { MessageBox.Show("折跃已在运行，请从任务栏切换到折跃。", "折跃"); return; }
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new RiftWindow(Array.IndexOf(args, "--sgp") >= 0));
        }
    }

    internal RiftWindow(bool sgp)
    {
        extended = sgp;
        Text = "折跃  Riftfolio";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Size = new Size(1280, 880);
        MinimumSize = new Size(660, 520);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(14, 18, 26);
        browser.DefaultBackgroundColor = BackColor;
        browser.Dock = DockStyle.Fill;
        Controls.Add(browser);
        FormClosing += delegate { closed = true; if (pipe != null) pipe.Dispose(); };
        Shown += Boot;
    }

    async void Boot(object sender, EventArgs args)
    {
        try
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Riftfolio", "WebView");
            var environment = await CoreWebView2Environment.CreateAsync(null, folder);
            await browser.EnsureCoreWebView2Async(environment);
            if (closed) return;
            var view = browser.CoreWebView2;
            view.Settings.AreHostObjectsAllowed = false;
            view.Settings.AreDevToolsEnabled = false;
            view.Settings.AreDefaultContextMenusEnabled = false;
            view.Settings.IsStatusBarEnabled = false;
            view.SetVirtualHostNameToFolderMapping(Host, Path.Combine(Root, "ui"), CoreWebView2HostResourceAccessKind.Deny);
            view.NavigationStarting += (s,e) => { e.Cancel = e.Uri != Home; };
            view.PermissionRequested += (s,e) => { e.State = CoreWebView2PermissionState.Deny; };
            view.NewWindowRequested += (s,e) => {
                e.Handled = true;
                Uri target;
                if (e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out target)
                    && target.Scheme == "https" && (target.Host == "github.com" || target.Host == "lol.qq.com"))
                    Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true });
            };
            view.WebMessageReceived += Receive;
            await StartReader(false);
            if (!closed) view.Navigate(Home);
        }
        catch (Exception ex)
        {
            if (closed) return;
            MessageBox.Show(ex is WebView2RuntimeNotFoundException ?
                "请先安装 Microsoft Edge WebView2 运行时。" :
                "无法启动折跃，请检查应用文件是否完整并重新打开。", "折跃");
            Close();
        }
    }

    // One private pipe per launch. Only the child we just started is accepted.
    // The WebView continues at normal user privileges when the game is elevated.
    async Task StartReader(bool elevated)
    {
        var name = "Riftfolio-" + Guid.NewGuid().ToString("N");
        var acl = new PipeSecurity();
        acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, PipeAccessRights.FullControl, AccessControlType.Allow));
        var next = new NamedPipeServerStream(name, PipeDirection.InOut, 1,
            PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 4096, 4096, acl);
        try
        {
            var runtime = Path.Combine(Root, "runtime");
            var start = new ProcessStartInfo(Path.Combine(runtime, "node.exe"),
                "\""+Path.Combine(runtime,"reader.cjs")+"\" "+name+(extended ? " --sgp" : "")) {
                WorkingDirectory = runtime, UseShellExecute = elevated, CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            if (elevated) start.Verb = "runas";
            using (var child = Process.Start(start))
            {
                var wait = next.WaitForConnectionAsync();
                if (await Task.WhenAny(wait, Task.Delay(12000)) != wait) throw new TimeoutException();
                await wait;
                uint pid;
                if (closed || !GetNamedPipeClientProcessId(next.SafePipeHandle, out pid) || pid != child.Id)
                    throw new IOException();
            }
            var old = pipe;
            pipe = next;
            outgoing = new StreamWriter(next, new UTF8Encoding(false)) { AutoFlush = true };
            if (old != null) old.Dispose();
            needsPermission = false;
            Listen(next);
        }
        catch { next.Dispose(); throw; }
    }

    async void Listen(NamedPipeServerStream input)
    {
        try
        {
            var lines = new StreamReader(input, Encoding.UTF8);
            while (!closed && input == pipe)
            {
                var reply = await lines.ReadLineAsync();
                if (closed || input != pipe) return;
                if (reply == null) break;
                if (reply == "permissions") { needsPermission = true; continue; }
                if (reply == "ordinary") { needsPermission = false; continue; }
                browser.CoreWebView2.PostWebMessageAsJson(reply);
            }
        }
        catch (Exception) { }
        if (!closed && input == pipe)
        {
            browser.Visible = false;
            MessageBox.Show("本机读取服务已停止，请重新打开折跃。", "折跃");
            Close();
        }
    }

    async void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (closed || e.Source != Home || outgoing == null) return;
        try
        {
            var line = e.TryGetWebMessageAsString();
            if (line == null || line.Length > 2048 || line.Contains("\n") || line.Contains("\r")) return;
            if (line == "request-reader-permission")
            {
                if (switching || !needsPermission) return;
                switching = true;
                try { await StartReader(true); if (!closed) outgoing.WriteLine("subscribe"); }
                catch (Exception) {
                    if (!closed) MessageBox.Show("未切换权限。仍在用普通权限自动检测游戏。", "折跃");
                }
                finally { switching = false; }
                return;
            }
            outgoing.WriteLine(line);
        }
        catch (Exception) { if (!closed) Close(); }
    }
}

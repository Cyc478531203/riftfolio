using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

// Compile together with Window.cs, selecting DesktopSmoke as the entry point.
// A private empty directory prevents the test from contacting a real game.
internal static class DesktopSmoke
{
    [STAThread]
    static int Main()
    {
        var directory = Path.Combine(Path.GetTempPath(), "Riftfolio-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        Environment.SetEnvironmentVariable("RIFTFOLIO_LEAGUE_DIR", directory);
        Application.EnableVisualStyles();
        var window = new RiftWindow(false);
        var web = (WebView2)window.Controls[0];
        int result = 1;
        window.Shown += async delegate {
            try
            {
                for (var i = 0; i < 60; i++) {
                    await Task.Delay(250);
                    if (web.CoreWebView2 == null) continue;
                    string locked = await web.CoreWebView2.ExecuteScriptAsync(
                        "!!document.body && document.body.innerText.includes('未检测到英雄联盟客户端') && " +
                        "!document.querySelector('.localGame,.webLookup') && !!document.querySelector('[aria-label=\"搜索英雄\"]')");
                    if (locked == "true") { result = 0; break; }
                }
            }
            finally { window.Close(); }
        };
        try { Application.Run(window); }
        finally { Directory.Delete(directory, false); }
        return result;
    }
}

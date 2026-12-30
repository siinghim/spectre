using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Windows.Forms;

// Native artwork for the interval before the local reading room can paint.
// All text is drawn at the current window's pixel size, independently of the print.
internal sealed class OpeningPage : Control
{
    private readonly Stream source = typeof(OpeningPage).Assembly.GetManifestResourceStream("MARX.frontispiece.png");
    private readonly Bitmap mark;
    private Image print;
    private int stage;

    internal OpeningPage()
    {
        using (var stream = typeof(OpeningPage).Assembly.GetManifestResourceStream("MARX.marx.ico"))
        using (var icon = new Icon(stream, 256, 256))
        // Decode the PNG-backed ICO through its native handle on older .NET versions.
        using (var native = Icon.FromHandle(icon.Handle)) mark = native.ToBitmap();
        DoubleBuffered = true;
        ResizeRedraw = true;
        TabStop = false;
        AccessibleRole = AccessibleRole.StatusBar;
        AccessibleName = "MARX · 政治经济学共读";
        SetStage(1, "正在准备阅读窗口…");
    }

    internal void SetStage(int value, string message)
    {
        stage = value;
        Text = message;
        AccessibleDescription = message;
        Invalidate();
    }

    protected override void OnVisibleChanged(EventArgs args)
    {
        // Release the decoded pixels as soon as the reading room takes over.
        if (!Visible && print != null)
        {
            print.Dispose();
            print = null;
        }
        base.OnVisibleChanged(args);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            if (print != null) print.Dispose();
            mark.Dispose();
            source.Dispose();
        }
        base.Dispose(disposing);
    }

    private static void LineOfText(Graphics g, string text, Font font, Brush brush, float x, float y, float tracking)
    {
        using (var format = new StringFormat(StringFormat.GenericTypographic))
        {
            format.LineAlignment = StringAlignment.Center;
            format.FormatFlags |= StringFormatFlags.NoWrap;
            if (tracking == 0)
            {
                format.Alignment = StringAlignment.Center;
                g.DrawString(text, font, brush, x, y, format);
                return;
            }
            foreach (char ch in text)
            {
                string letter = ch.ToString();
                g.DrawString(letter, font, brush, x, y, format);
                x += g.MeasureString(letter, font, PointF.Empty, format).Width + tracking;
            }
        }
    }

    protected override void OnPaint(PaintEventArgs args)
    {
        base.OnPaint(args);
        int width = ClientSize.Width, height = ClientSize.Height;
        if (width < 1 || height < 1) return;
        if (print == null)
        {
            source.Position = 0;
            print = Image.FromStream(source);
        }

        Graphics g = args.Graphics;
        bool contrast = SystemInformation.HighContrast;
        Color paper = contrast ? SystemColors.Window : BackColor;
        Color ink = contrast ? SystemColors.WindowText : Color.FromArgb(42, 36, 30);
        Color red = contrast ? ink : Color.FromArgb(150, 40, 34);
        Color muted = contrast ? ink : Color.FromArgb(103, 87, 68);
        Color divider = contrast ? ink : Color.FromArgb(200, 181, 153);
        g.Clear(paper);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.Half;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

        // Fit a complete page, including all five portraits, even in a short window.
        float s = Math.Min(width / 1080f, height / 800f);
        float cx = width / 2f, y = (height - 800 * s) / 2;
        int w = (int)Math.Round(960 * s);
        int h = (int)Math.Round((double)w * print.Height / print.Width);
        int left = (width - w) / 2;
        int top = (int)Math.Round(y + 128 * s);
        int logo = (int)Math.Round(42 * s);
        float head = y + 86 * s;
        float hairline = Math.Max(1, (float)Math.Round(s));
        float small = Math.Min(22 * s, Math.Max(13, 15 * s));
        string displayFace = s < 0.9f ? "Microsoft YaHei UI" : "STZhongsong";
        using (var black = new SolidBrush(ink))
        using (var accent = new SolidBrush(red))
        using (var grey = new SolidBrush(muted))
        using (var rule = new SolidBrush(divider))
        using (var wordmark = new Font("Georgia", 36 * s, FontStyle.Bold, GraphicsUnit.Pixel))
        using (var title = new Font(displayFace, 22 * s, GraphicsUnit.Pixel))
        using (var quote = new Font(displayFace, 26 * s, GraphicsUnit.Pixel))
        using (var meta = new Font("Microsoft YaHei UI", small, GraphicsUnit.Pixel))
        using (var edges = new ImageAttributes())
        {
            g.DrawImage(mark, new Rectangle(left, (int)Math.Round(head - logo / 2f), logo, logo));
            LineOfText(g, "MARX", wordmark, black, left + 54 * s, head, 3 * s);
            g.FillRectangle(rule, left + 212 * s, (float)Math.Round(head), 536 * s, hairline);
            LineOfText(g, "政治经济学共读", title, accent, left + w - 184 * s, head, 5 * s);

            edges.SetWrapMode(WrapMode.TileFlipXY);
            g.DrawImage(print, new Rectangle(left, top, w, h), 0, 0, print.Width, print.Height, GraphicsUnit.Pixel, edges);

            LineOfText(g, "哲学家们只是用不同的方式解释世界，问题在于改变世界。", quote, black, cx, y + 586 * s, 0);
            LineOfText(g, "马克思《关于费尔巴哈的提纲》第十一条  ·  1845 年稿本", meta, grey, cx, y + 631 * s, 0);

            // Discrete milestones follow the actual WebView, server and page events.
            if (stage > 0)
                for (int i = 0; i < 3; i++)
                    g.FillRectangle(i < stage ? accent : rule, cx + (40 * i - 56) * s,
                        (float)Math.Round(y + 692 * s), 32 * s, Math.Max(2, 2.5f * s));
            LineOfText(g, Text, meta, accent, cx, y + 726 * s, 0);
        }
    }
}

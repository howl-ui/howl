# Every icon of the app, from the one drawing it is made of (build-resources/howl.jpg).
#
#   powershell -ExecutionPolicy Bypass -File scripts/build-icons.ps1
#
# The drawing's pencil lines are thin and light. Shrunk as they are they disappear, so each size
# is made from the drawing itself: contrast up, and below 64px a closer crop with the lines
# thickened by about a third of an icon pixel. Never resize one icon into another.
param([string]$Preview = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class HowlIcons
{
    static int side, tall;
    static byte[] grey;

    public static void Load(string file)
    {
        using (var source = new Bitmap(file))
        {
            side = source.Width; tall = source.Height;
            var box = new Rectangle(0, 0, side, tall);
            var data = source.LockBits(box, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            var raw = new byte[data.Stride * tall];
            Marshal.Copy(data.Scan0, raw, 0, raw.Length);
            source.UnlockBits(data);
            grey = new byte[side * tall];
            for (int y = 0; y < tall; y++)
                for (int x = 0; x < side; x++)
                {
                    int i = y * data.Stride + x * 3;
                    grey[y * side + x] = (byte)((raw[i] + raw[i + 1] + raw[i + 2]) / 3);
                }
        }
    }

    // The part of the drawing an icon of this size shows, its lines darkened and thickened.
    // As a template (macOS' menu bar), the lines alone: black, as opaque as they are dark.
    static Bitmap Part(int size, bool template)
    {
        bool small = size < 64;
        Rectangle crop = small ? new Rectangle(178, 112, 378, 378) : new Rectangle(134, 14, 470, 470);
        double contrast = small ? 2.3 : 1.75, black = small ? 118 : 95;
        int reach = small ? (int)Math.Round(crop.Width / (double)size * 0.32) : 0;
        var raw = new byte[crop.Width * crop.Height * 4];
        for (int y = 0; y < crop.Height; y++)
            for (int x = 0; x < crop.Width; x++)
            {
                int darkest = 255;
                for (int dy = -reach; dy <= reach; dy++)
                    for (int dx = -reach; dx <= reach; dx++)
                    {
                        if (dx * dx + dy * dy > reach * reach) continue;
                        int sx = Math.Min(side - 1, Math.Max(0, crop.X + x + dx));
                        int sy = Math.Min(tall - 1, Math.Max(0, crop.Y + y + dy));
                        darkest = Math.Min(darkest, grey[sy * side + sx]);
                    }
                double value = Math.Max(0, Math.Min(255, (darkest - black) * contrast));
                int i = (y * crop.Width + x) * 4;
                byte ink = template ? (byte)0 : (byte)value;
                raw[i] = raw[i + 1] = raw[i + 2] = ink;
                raw[i + 3] = template ? (byte)Math.Max(0, 255 - value * 1.35) : (byte)255;
            }
        var part = new Bitmap(crop.Width, crop.Height, PixelFormat.Format32bppArgb);
        var data = part.LockBits(new Rectangle(0, 0, crop.Width, crop.Height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        Marshal.Copy(raw, 0, data.Scan0, raw.Length);
        part.UnlockBits(data);
        return part;
    }

    public static byte[] Png(int size, bool template)
    {
        using (var part = Part(size, template))
        using (var scaled = new Bitmap(size, size, PixelFormat.Format32bppArgb))
        using (var icon = new Bitmap(size, size, PixelFormat.Format32bppArgb))
        {
            using (var g = Graphics.FromImage(scaled))
            using (var edges = new ImageAttributes())
            {
                edges.SetWrapMode(WrapMode.TileFlipXY);
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.DrawImage(part, new Rectangle(0, 0, size, size), 0, 0, part.Width, part.Height, GraphicsUnit.Pixel, edges);
            }
            using (var g = Graphics.FromImage(icon))
            using (var brush = new TextureBrush(scaled))
            using (var shape = new GraphicsPath())
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                float d = size * 0.42f, e = size;
                shape.AddArc(0, 0, d, d, 180, 90); shape.AddArc(e - d, 0, d, d, 270, 90);
                shape.AddArc(e - d, e - d, d, d, 0, 90); shape.AddArc(0, e - d, d, d, 90, 90);
                shape.CloseFigure();
                if (template) g.DrawImageUnscaled(scaled, 0, 0); else g.FillPath(brush, shape);
            }
            using (var stream = new MemoryStream()) { icon.Save(stream, ImageFormat.Png); return stream.ToArray(); }
        }
    }

    public static void Ico(string file, int[] sizes)
    {
        using (var w = new BinaryWriter(File.Create(file)))
        {
            w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)sizes.Length);
            var pngs = Array.ConvertAll(sizes, s => Png(s, false));
            int at = 6 + 16 * sizes.Length;
            for (int i = 0; i < sizes.Length; i++)
            {
                byte s = (byte)(sizes[i] >= 256 ? 0 : sizes[i]);
                w.Write(s); w.Write(s); w.Write((byte)0); w.Write((byte)0);
                w.Write((ushort)1); w.Write((ushort)32); w.Write(pngs[i].Length); w.Write(at);
                at += pngs[i].Length;
            }
            foreach (var png in pngs) w.Write(png);
        }
    }

    public static void Icns(string file)
    {
        string[] kinds = { "ic07", "ic08", "ic09", "ic10" };
        int[] sizes = { 128, 256, 512, 1024 };
        using (var body = new MemoryStream())
        {
            for (int i = 0; i < kinds.Length; i++)
            {
                var png = Png(sizes[i], false);
                Tag(body, kinds[i], png.Length + 8);
                body.Write(png, 0, png.Length);
            }
            using (var f = File.Create(file)) { Tag(f, "icns", (int)body.Length + 8); body.WriteTo(f); }
        }
    }

    static void Tag(Stream s, string kind, int length)
    {
        foreach (char c in kind) s.WriteByte((byte)c);
        for (int shift = 24; shift >= 0; shift -= 8) s.WriteByte((byte)(length >> shift));
    }
}
'@

[HowlIcons]::Load("$root\build-resources\howl.jpg")
function Save-Png($file, $size, $template = $false) {
  [IO.File]::WriteAllBytes("$root\$file", [HowlIcons]::Png($size, $template))
}
Save-Png 'resources\icon.png' 1024
Save-Png 'resources\logo.png' 256
Save-Png 'resources\tray.png' 16
Save-Png 'resources\tray@2x.png' 32
Save-Png 'resources\trayTemplate.png' 16 $true
Save-Png 'resources\trayTemplate@2x.png' 32 $true
foreach ($size in 16, 22, 24, 32, 48, 64, 128, 256, 512) { Save-Png "build-resources\icons\${size}x$size.png" $size }
[HowlIcons]::Ico("$root\resources\tray.ico", (16, 20, 24, 28, 32, 40, 48))
[HowlIcons]::Ico("$root\build-resources\icon.ico", (16, 20, 24, 28, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256))
Copy-Item "$root\build-resources\icon.ico" "$root\resources\icon.ico"
[HowlIcons]::Icns("$root\resources\icon.icns")

if ($Preview) {
  # Real size on a dark and a light taskbar, and the small ones again four times larger.
  $sheet = New-Object Drawing.Bitmap 900, 560
  $g = [Drawing.Graphics]::FromImage($sheet)
  $g.Clear([Drawing.Color]::FromArgb(28, 28, 28))
  $g.FillRectangle([Drawing.Brushes]::WhiteSmoke, 450, 0, 450, 280)
  foreach ($left in 10, 460) {
    $x = $left
    foreach ($size in 16, 24, 32, 48, 256) {
      $icon = [Drawing.Image]::FromStream((New-Object IO.MemoryStream (, [HowlIcons]::Png($size, $false))))
      $g.DrawImage($icon, $x, 12, $size, $size); $x += $size + 12
    }
  }
  $g.InterpolationMode = 'NearestNeighbor'
  $x = 10
  foreach ($size in 16, 24, 32, 48) {
    $icon = [Drawing.Image]::FromStream((New-Object IO.MemoryStream (, [HowlIcons]::Png($size, $false))))
    $g.DrawImage($icon, $x, 300, $size * 5, $size * 5); $x += $size * 5 + 16
  }
  $sheet.Save($Preview)
}
'icons made'

# The character and the taskbar's buttons (resources/art), from the drawing (build-resources/howl.jpg).
#
#   powershell -ExecutionPolicy Bypass -File scripts/build-art.ps1
#
# Only the pencil lines are kept, as white ink on nothing, so the views can colour them. The face
# and the open mouth are separate pictures: together they howl, and the face alone, whose eyes the
# drawing already closes, sleeps (renderer/lib/Howler.svelte draws the closed mouth).
# `small` is cropped to the face with thicker lines, for sizes where thin ones would vanish.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class HowlArt
{
    static int side, tall;
    static double[] grey, around;

    public static void Load(string file)
    {
        using (var source = new Bitmap(file))
        {
            side = source.Width; tall = source.Height;
            var data = source.LockBits(new Rectangle(0, 0, side, tall), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            var raw = new byte[data.Stride * tall];
            Marshal.Copy(data.Scan0, raw, 0, raw.Length);
            source.UnlockBits(data);
            grey = new double[side * tall];
            for (int y = 0; y < tall; y++)
                for (int x = 0; x < side; x++)
                {
                    int i = y * data.Stride + x * 3;
                    grey[y * side + x] = (raw[i] + raw[i + 1] + raw[i + 2]) / 3.0;
                }
        }
        // The paper around each point: a line is what is darker than it, on the shading or off it.
        around = Blur(Blur(grey, 9), 9);
    }

    static double[] Blur(double[] from, int reach)
    {
        var across = new double[from.Length]; var both = new double[from.Length];
        for (int y = 0; y < tall; y++)
            for (int x = 0; x < side; x++)
            {
                double sum = 0; int n = 0;
                for (int d = -reach; d <= reach; d++)
                    if (x + d >= 0 && x + d < side) { sum += from[y * side + x + d]; n++; }
                across[y * side + x] = sum / n;
            }
        for (int y = 0; y < tall; y++)
            for (int x = 0; x < side; x++)
            {
                double sum = 0; int n = 0;
                for (int d = -reach; d <= reach; d++)
                    if (y + d >= 0 && y + d < tall) { sum += across[(y + d) * side + x]; n++; }
                both[y * side + x] = sum / n;
            }
        return both;
    }

    static double Ink(int x, int y)
    {
        if (x < 0 || y < 0 || x >= side || y >= tall) return 0;
        int i = y * side + x;
        return Math.Max(0, Math.Min(1, (around[i] - grey[i] - 7) / 34));
    }

    // The open mouth, as an ellipse around it in the drawing.
    static bool InMouth(int x, int y)
    {
        double dx = (x - 364.5) / 58, dy = (y - 375.0) / 57;
        return dx * dx + dy * dy < 1;
    }

    public static void Save(string file, Rectangle crop, int width, int reach, bool mouth)
    {
        var raw = new byte[crop.Width * crop.Height * 4];
        for (int y = 0; y < crop.Height; y++)
            for (int x = 0; x < crop.Width; x++)
            {
                double ink = 0;
                for (int dy = -reach; dy <= reach; dy++)
                    for (int dx = -reach; dx <= reach; dx++)
                    {
                        if (dx * dx + dy * dy > reach * reach) continue;
                        int sx = crop.X + x + dx, sy = crop.Y + y + dy;
                        if (InMouth(sx, sy) == mouth) ink = Math.Max(ink, Ink(sx, sy));
                    }
                int i = (y * crop.Width + x) * 4;
                raw[i] = raw[i + 1] = raw[i + 2] = 255;
                raw[i + 3] = (byte)(ink * 255);
            }
        using (var part = new Bitmap(crop.Width, crop.Height, PixelFormat.Format32bppArgb))
        {
            var data = part.LockBits(new Rectangle(0, 0, crop.Width, crop.Height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
            Marshal.Copy(raw, 0, data.Scan0, raw.Length);
            part.UnlockBits(data);
            int high = (int)Math.Round(width * crop.Height / (double)crop.Width);
            using (var scaled = new Bitmap(width, high, PixelFormat.Format32bppArgb))
            {
                using (var g = Graphics.FromImage(scaled))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(part, 0, 0, width, high);
                }
                scaled.Save(file, ImageFormat.Png);
            }
        }
    }

    // The buttons under the window's picture in the taskbar: white, as Windows' own are.
    public static void Button(string file, string glyph)
    {
        using (var icon = new Bitmap(32, 32, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(icon))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            var white = Brushes.White;
            if (glyph == "pause") { g.FillRectangle(white, 9, 7, 5, 18); g.FillRectangle(white, 18, 7, 5, 18); }
            if (glyph == "play") g.FillPolygon(white, new[] { new PointF(10, 6), new PointF(26, 16), new PointF(10, 26) });
            if (glyph == "next") { g.FillPolygon(white, new[] { new PointF(7, 7), new PointF(20, 16), new PointF(7, 25) }); g.FillRectangle(white, 21, 7, 4, 18); }
            if (glyph == "previous") { g.FillPolygon(white, new[] { new PointF(25, 7), new PointF(12, 16), new PointF(25, 25) }); g.FillRectangle(white, 7, 7, 4, 18); }
            icon.Save(file, ImageFormat.Png);
        }
    }
}
'@

$art = "$root\resources\art"
New-Item -ItemType Directory -Force $art | Out-Null
[HowlArt]::Load("$root\build-resources\howl.jpg")
$face = New-Object Drawing.Rectangle 172, 60, 390, 390
$bust = New-Object Drawing.Rectangle 128, 20, 480, 480
foreach ($mouth in $false, $true) {
  $part = if ($mouth) { 'mouth' } else { 'face' }
  [HowlArt]::Save("$art\$part-small.png", $face, 156, 2, $mouth)
  [HowlArt]::Save("$art\$part.png", $bust, 480, 0, $mouth)
}
foreach ($glyph in 'previous', 'play', 'pause', 'next') { [HowlArt]::Button("$art\taskbar-$glyph.png", $glyph) }
'art made'

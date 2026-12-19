# Use Windows' PNG decoder without changing the Terrarium channel values.
param([Parameter(Mandatory)][string]$Directory)
$ErrorActionPreference = 'Stop'
$folder = (Resolve-Path -LiteralPath $Directory).ProviderPath
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
if (($folder + '\').StartsWith(($repo + '\'), [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Use a temporary directory outside the repository.'
}
Add-Type -AssemblyName PresentationCore

# z12 tile bounds for the 40.05 km square centered on Erwanping.
foreach ($x in 3420..3424) {
    foreach ($y in 1770..1774) {
        $stem = Join-Path $folder "$x-$y"
        $url = "https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/$x/$y.png"
        if (!(Test-Path -LiteralPath "$stem.png")) {
            $headers = curl.exe --fail --silent --show-error --max-time 30 --retry 2 --dump-header - --output "$stem.png" $url
            if ($LASTEXITCODE -ne 0) { throw "Download failed: $x/$y" }
            $headers | Select-String -Pattern '^x-amz-meta-x-imagery-sources:' | ForEach-Object Line
        }
        $frame = [System.Windows.Media.Imaging.BitmapFrame]::Create(
            [uri]::new("$stem.png"),
            [System.Windows.Media.Imaging.BitmapCreateOptions]::IgnoreColorProfile,
            [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
        if ($frame.PixelWidth -ne 256 -or $frame.PixelHeight -ne 256) { throw "Unexpected tile: $x/$y" }
        $image = [System.Windows.Media.Imaging.FormatConvertedBitmap]::new(
            $frame, [System.Windows.Media.PixelFormats]::Rgb24, $null, 0)
        $pixels = [byte[]]::new(256 * 256 * 3)
        $image.CopyPixels($pixels, 256 * 3, 0)
        [IO.File]::WriteAllBytes("$stem.rgb", $pixels)
        Write-Output "Decoded $x/$y"
    }
}

param(
  [int]$Port = 8765
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://localhost:$Port/")
$Listener.Start()
Write-Host "Halal Map Korea server running at http://localhost:$Port/"

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".svg"  = "image/svg+xml"
  ".png"  = "image/png"
  ".md"   = "text/markdown; charset=utf-8"
}

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $ReqPath = $Context.Request.Url.AbsolutePath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($ReqPath)) { $ReqPath = "index.html" }

    $SafePath = [System.IO.Path]::GetFullPath((Join-Path $Root $ReqPath))
    if (-not $SafePath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $SafePath -PathType Leaf)) {
      $Context.Response.StatusCode = 404
      $Bytes = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
      $Context.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
      $Context.Response.Close()
      continue
    }

    $Ext = [System.IO.Path]::GetExtension($SafePath).ToLowerInvariant()
    $ContentType = $MimeTypes[$Ext]
    if (-not $ContentType) { $ContentType = "application/octet-stream" }

    $FileBytes = [System.IO.File]::ReadAllBytes($SafePath)
    $Context.Response.ContentType = $ContentType
    $Context.Response.ContentLength64 = $FileBytes.Length
    $Context.Response.OutputStream.Write($FileBytes, 0, $FileBytes.Length)
    $Context.Response.Close()
  }
} finally {
  $Listener.Stop()
}

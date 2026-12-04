param(
  [Parameter(Mandatory = $true)]
  [string]$SpotId,

  [Parameter(Mandatory = $true)]
  [ValidateSet("dechet", "chimique", "bacteriologique", "autre")]
  [string]$Type,

  [Parameter(Mandatory = $true)]
  [string]$Description,

  [string]$ApiUrl = "http://localhost:3000/api/pollution"
)

$payload = @{
  spotId = $SpotId
  type = $Type
  description = $Description
} | ConvertTo-Json -Compress

# Passer le JSON par un fichier évite que Windows PowerShell retire les guillemets
# lors du transfert d'arguments vers curl.exe.
$bodyFile = Join-Path ([System.IO.Path]::GetTempPath()) ("waveguard-{0}.json" -f [guid]::NewGuid())
$utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
$curlExitCode = 1

try {
  [System.IO.File]::WriteAllText($bodyFile, $payload, $utf8WithoutBom)
  & curl.exe -i -X POST $ApiUrl `
    -H "Content-Type: application/json" `
    --data-binary "@$bodyFile"
  $curlExitCode = $LASTEXITCODE
}
finally {
  Remove-Item -LiteralPath $bodyFile -Force -ErrorAction SilentlyContinue
}

exit $curlExitCode

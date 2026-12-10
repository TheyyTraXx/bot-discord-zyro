#requires -version 5.1
<#
  invite.ps1 -- imprime el enlace de invitacion OAuth2 del bot y (opcional) lo abre.

  el client_id lo saca del token (campo aud) o de DISCORD_CLIENT_ID.
  token:  dentro de la carpeta -> .env  (linea TOKEN=...), o -TokenFile <ruta>, o -EnvFile <ruta>
  solo el link, sin tocar el token: -ClientId 123456789012345678

  el token NUNCA se imprime ni se guarda; se saca de memoria al salir.
#>
[CmdletBinding()]
param(
  [string]$EnvFile = '',
  [string]$TokenFile = '',
  [string]$ClientId = '',
  [string]$Perms = 'ManageChannels,ManageRoles,KickMembers,BanMembers,ModerateMembers,ManageMessages,ReadMessageHistory,AddReactions,AttachFiles,EmbedLinks,SendMessages,ViewChannel,ManageNicknames',
  [string]$GuildId = '',
  [switch]$Open
)

$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
function Read-Secret([string]$text) {
  $m = [regex]::Match($text, 'TOKEN\s*=\s*([^\r\n]+)')
  if (-not $m.Success) { return $null }
  return $m.Groups[1].Value.Trim().Trim('"').Trim("'")
}

$token = $null
if ($TokenFile -and (Test-Path -LiteralPath $TokenFile)) {
  $token = Read-Secret (Get-Content -LiteralPath $TokenFile -Raw)
} elseif ($EnvFile -and (Test-Path -LiteralPath $EnvFile)) {
  $token = Read-Secret (Get-Content -LiteralPath $EnvFile -Raw)
} elseif (Test-Path -LiteralPath (Join-Path $Here '.env')) {
  $token = Read-Secret (Get-Content -LiteralPath (Join-Path $Here '.env') -Raw)
}

if (-not $ClientId) {
  if (-not $token) {
    throw 'sin token: pone la linea TOKEN=... en .env junto a este script, o pasa -TokenFile <ruta>, o -ClientId <id>'
  }
  # token en formato nuevo: primer segmento base64url -> JSON -> aud = client_id
  $part = ($token -split '\.')[0].PadRight([math]::Ceiling(($token -split '\.')[0].Length / 4) * 4, '=').Replace('-', '+').Replace('_', '/')
  try {
    $decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($part)) | ConvertFrom-Json
    $ClientId = [string]$decoded.aud
  } catch {
    throw 'no pude leer el client_id del token (formato viejo/roto). pasa -ClientId a mano: Discord Developers > tu app > General Information > Application ID'
  }
  if (-not $ClientId -or $ClientId -notmatch '^\d{17,20}$') { throw 'client_id invalido leido del token. pasa -ClientId a mano' }
}
$token = $null

$permBits = [int64]0
foreach ($n in ($Perms -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })) {
  $bit = switch ($n) {
    'CreateInstantInvite' { 1 }            'KickMembers' { 2 }
    'BanMembers' { 4 }                     'Administrator' { 8 }
    'ManageChannels' { 16 }                'ManageGuild' { 32 }
    'AddReactions' { 64 }                  'ViewAuditLog' { 128 }
    'PrioritySpeaker' { 256 }              'Stream' { 512 }
    'ViewChannel' { 1024 }                 'SendMessages' { 2048 }
    'SendTTSMessages' { 4096 }             'ManageMessages' { 8192 }
    'EmbedLinks' { 16384 }                 'AttachFiles' { 32768 }
    'ReadMessageHistory' { 65536 }         'MentionEveryone' { 131072 }
    'UseExternalEmojis' { 262144 }         'ViewGuildInsights' { 524288 }
    'Connect' { 1048576 }                  'Speak' { 2097152 }
    'MuteMembers' { 4194304 }              'DeafenMembers' { 8388608 }
    'MoveMembers' { 16777216 }             'UseVAD' { 33554432 }
    'ChangeNickname' { 67108864 }          'ManageNicknames' { 134217728 }
    'ManageRoles' { 268435456 }            'ManageWebhooks' { 536870912 }
    'ManageGuildExpressions' { 1073741824 } 'UseApplicationCommands' { 2147483648 }
    'RequestToSpeak' { 4294967296 }        'ManageEvents' { 8589934592 }
    'ManageThreads' { 17179869184 }        'CreatePublicThreads' { 34359738368 }
    'CreatePrivateThreads' { 68719476736 } 'UseExternalStickers' { 137438953472 }
    'SendMessagesInThreads' { 274877906944 } 'UseEmbeddedActivities' { 549755813888 }
    'ModerateMembers' { 1099511627776 }    'ViewCreatorMonetizationAnalytics' { 2199023255552 }
    'UseSoundboard' { 4398046511104 }      'CreateGuildExpressions' { 8796093022208 }
    'CreateEvents' { 17592186044416 }      'UseExternalSounds' { 35184372088832 }
    'SendVoiceMessages' { 70368744177664 }
    default { throw ('permiso desconocido: ' + $n) }
  }
  $permBits = $permBits -bor [int64]$bit
}

$q = @(
  ('client_id=' + $ClientId),
  'scope=bot%20applications.commands',
  ('permissions=' + $permBits)
)
if ($GuildId) { $q += 'guild_id=' + $GuildId; $q += 'disable_guild_select=true' }
$sep = '{0}' -f [char]38
$url = 'https://discord.com/oauth2/authorize?' + ($q -join $sep)

Write-Host ('[invite] client_id: ' + $ClientId)
Write-Host ('[invite] permisos : ' + $permBits)
Write-Host ''
Write-Output $url
if ($Open) { Start-Process $url }
<#
  CI Monitor - local collector (no server, nothing to install)
  -----------------------------------------------------------------
  Reads   ..\config\profiles.json   (written by the dashboard: Settings > Collector)
  Writes  ..\data\collected.js      (loaded by index.html via a <script> tag)

  What it collects (sources the browser page cannot read directly):
    * Company newsroom / press-release pages (HTML link discovery + article text)
    * RSS / Atom feeds (Google News search, trade press, PR wires, EMA)
  Rules it follows:
    * Identifies itself honestly (User-Agent below) and never imitates a browser.
    * Checks robots.txt before fetching any page; disallowed pages are skipped and reported.
    * Never bypasses logins, paywalls, CAPTCHAs or HTTP 403 blocks - they are reported as "Blocked".
    * Waits between requests to the same host.
  Run:   powershell -ExecutionPolicy Bypass -File collector\collect.ps1
#>
param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [int]$MaxArticlesPerSource = 12,
  [int]$KeepDays = 180,
  [int]$DelayMs = 1500,
  [switch]$Force   # ignore per-source frequency and check every source now
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$UA = "CI-Monitor-Prototype/0.2 (internal competitive-intelligence research; respects robots.txt)"
$configPath = Join-Path $Root "config\profiles.json"
$outPath    = Join-Path $Root "data\collected.js"
$nowUtc     = (Get-Date).ToUniversalTime()
$runStamp   = $nowUtc.ToString("o")

function Write-Log($msg) { Write-Host ("[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg) }

if (-not (Test-Path $configPath)) { throw "No config found at $configPath. Open the dashboard > Settings > Collector and save the configuration first." }
$config = Get-Content $configPath -Raw -Encoding UTF8 | ConvertFrom-Json

# ---------- load previous output (accumulate history) ----------
$prev = $null
if (Test-Path $outPath) {
  $raw = Get-Content $outPath -Raw -Encoding UTF8
  $json = $raw -replace '^\s*window\.CI_COLLECTED\s*=\s*', '' -replace ';\s*$', ''
  try { $prev = $json | ConvertFrom-Json } catch { Write-Log "Previous data file unreadable - starting fresh." }
}
$items = New-Object System.Collections.ArrayList
$seen  = @{}
if ($prev -and $prev.items) {
  $cutoff = $nowUtc.AddDays(-$KeepDays)
  foreach ($it in $prev.items) {
    if ([datetime]::Parse($it.fetched).ToUniversalTime() -ge $cutoff) { [void]$items.Add($it); $seen[$it.url] = $true }
  }
}
$skippedOld = New-Object System.Collections.ArrayList
if ($prev -and $prev.skippedOld) { foreach ($u in $prev.skippedOld) { [void]$skippedOld.Add($u); $seen[$u] = $true } }
$sourceStatus = @{}
if ($prev -and $prev.sources) { foreach ($p in $prev.sources.PSObject.Properties) { $sourceStatus[$p.Name] = $p.Value } }

# ---------- helpers ----------
$lastHit = @{}
function Get-Url([string]$url) {
  $u = [Uri]$url
  if ($lastHit.ContainsKey($u.Host)) {
    $wait = $DelayMs - ((Get-Date) - $lastHit[$u.Host]).TotalMilliseconds
    if ($wait -gt 0) { Start-Sleep -Milliseconds ([int]$wait) }
  }
  $lastHit[$u.Host] = (Get-Date).AddMilliseconds($(if ($u.Host -like "news.google.*") { 6000 } else { 0 }))
  $r = Invoke-WebRequest -UseBasicParsing -Uri $url -Headers @{ "User-Agent" = $UA } -TimeoutSec 30 -MaximumRedirection 5
  # Decode bytes ourselves: charset from header, else from <meta charset>, else UTF-8
  $bytes = $r.RawContentStream.ToArray()
  $cs = ""
  if ($r.Headers["Content-Type"] -match 'charset=([\w-]+)') { $cs = $Matches[1] }
  if (-not $cs) { $head = [Text.Encoding]::ASCII.GetString($bytes, 0, [Math]::Min(4096, $bytes.Length)); if ($head -match '(?i)charset\s*=\s*["'']?([\w-]+)') { $cs = $Matches[1] } }
  $enc = [Text.Encoding]::UTF8
  if ($cs) { try { $enc = [Text.Encoding]::GetEncoding($cs) } catch { } }
  return $enc.GetString($bytes)
}

$robotsCache = @{}
function Test-Robots([string]$url) {
  $u = [Uri]$url; $key = $u.Scheme + "://" + $u.Host
  if (-not $robotsCache.ContainsKey($key)) {
    $rules = @()
    try {
      $txt = Get-Url ($key + "/robots.txt"); $applies = $false
      foreach ($line in ($txt -split "`n")) {
        $l = ($line -replace '#.*', '').Trim()
        if ($l -match '^(?i)user-agent:\s*(.+)$') { $agent = $Matches[1].Trim(); $applies = ($agent -eq '*' -or $agent -like 'CI-Monitor*') }
        elseif ($applies -and $l -match '^(?i)disallow:\s*(.*)$') { $p = $Matches[1].Trim(); if ($p) { $rules += $p } }
      }
    } catch { }   # no robots.txt (404) or unreadable => no extra restrictions
    $robotsCache[$key] = $rules
  }
  foreach ($p in $robotsCache[$key]) {
    $rx = '^' + [regex]::Escape($p).Replace('\*', '.*').Replace('\$', '$')
    if ($u.PathAndQuery -match $rx) { return $false }
  }
  return $true
}

function Remove-Html([string]$h) {
  if (-not $h) { return "" }
  $h = [regex]::Replace($h, '(?is)<(script|style|noscript|svg|nav|footer|header|form)[^>]*>.*?</\1>', ' ')
  $h = [regex]::Replace($h, '(?s)<[^>]+>', ' ')
  $h = [Net.WebUtility]::HtmlDecode($h)
  return ([regex]::Replace($h, '\s+', ' ')).Trim()
}

function Get-Meta([string]$html, [string]$name) {
  $m = [regex]::Match($html, '(?is)<meta[^>]+(?:property|name)\s*=\s*["'']' + [regex]::Escape($name) + '["''][^>]*content\s*=\s*["'']([^"'']*)["'']')
  if (-not $m.Success) { $m = [regex]::Match($html, '(?is)<meta[^>]+content\s*=\s*["'']([^"'']*)["''][^>]*(?:property|name)\s*=\s*["'']' + [regex]::Escape($name) + '["'']') }
  if ($m.Success) { return [Net.WebUtility]::HtmlDecode($m.Groups[1].Value).Trim() } else { return "" }
}

function Find-Date([string]$html, [string]$text) {
  foreach ($n in @("article:published_time", "og:published_time", "datePublished", "date", "dc.date", "pubdate")) { $v = Get-Meta $html $n; if ($v) { return $v } }
  $m = [regex]::Match($html, '(?is)"datePublished"\s*:\s*"([^"]+)"'); if ($m.Success) { return $m.Groups[1].Value }
  $m = [regex]::Match($html, '(?is)<time[^>]+datetime\s*=\s*["'']([^"'']+)["'']'); if ($m.Success) { return $m.Groups[1].Value }
  # Only look at the start of the article (dateline), not dates mentioned further down
  if ($text.Length -gt 1200) { $text = $text.Substring(0, 1200) }
  $m = [regex]::Match($text, '(?i)\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+(\d{1,2}),\s+(\d{4})\b')
  if ($m.Success) { return ("{0} {1}, {2}" -f $m.Groups[1].Value.Substring(0, 3), $m.Groups[2].Value, $m.Groups[3].Value) }
  $m = [regex]::Match($text, '\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}\b'); if ($m.Success) { return $m.Value }
  $m = [regex]::Match($text, '\b\d{1,2}\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}\b'); if ($m.Success) { return $m.Value }
  $m = [regex]::Match($text, '(?i)\b(JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)\s+\d{1,2},\s+\d{4}\b'); if ($m.Success) { return $m.Value }
  $m = [regex]::Match($text, '\b(\d{4})-(\d{2})-(\d{2})\b'); if ($m.Success) { return $m.Value }
  $m = [regex]::Match($text, '\b(0?[1-9]|1[0-2])[./](0?[1-9]|[12]\d|3[01])[./](20\d{2})\b'); if ($m.Success) { return ("{0}-{1:D2}-{2:D2}" -f $m.Groups[3].Value, [int]$m.Groups[1].Value, [int]$m.Groups[2].Value) }
  return ""
}

function ConvertTo-IsoDate([string]$s) {
  if (-not $s) { return "" }
  $d = [datetime]::MinValue
  if ([datetime]::TryParse($s, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal, [ref]$d)) { return $d.ToUniversalTime().ToString("o") }
  return ""
}

# A publication date can never be later than the moment the page was collected. Dates taken from page text
# sometimes are (a meeting or congress date mentioned near the top); then use the date in the web address
# (e.g. .../med-cor-2026-10-01) if there is one, otherwise leave it empty ("Not reported").
function Get-SafeDate([string]$published, [string]$url) {
  $iso = ConvertTo-IsoDate $published
  $limit = (Get-Date).ToUniversalTime().AddDays(1)
  if ($iso -and [datetime]::Parse($iso).ToUniversalTime() -le $limit) { return $published }
  $m = [regex]::Match($url, '(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])')
  if ($m.Success) { $u = "{0}-{1}-{2}" -f $m.Groups[1].Value, $m.Groups[2].Value, $m.Groups[3].Value; if ([datetime]::Parse($u) -le $limit) { return $u } }
  return ""
}

function Add-Item($src, [string]$url, [string]$title, [string]$text, [string]$published, [string]$extra) {
  if (-not $url -or $seen.ContainsKey($url)) { return $false }
  $seen[$url] = $true
  $published = Get-SafeDate $published $url
  if ($text.Length -gt 20000) { $text = $text.Substring(0, 20000) }   # long enough for full earnings releases
  [void]$items.Add([pscustomobject]@{
    id = "R-" + ([BitConverter]::ToString((New-Object Security.Cryptography.SHA1Managed).ComputeHash([Text.Encoding]::UTF8.GetBytes($url))) -replace '-', '').Substring(0, 16)
    sourceId = $src.id; sourceName = $src.name; sourceType = $src.type; sourceCat = $src.cat; company = $src.company
    profileIds = @($src.profileIds); url = $url; title = $title.Trim(); text = $text; published = (ConvertTo-IsoDate $published)
    publishedRaw = $published; fetched = $runStamp; via = $extra })
  return $true
}

function Get-SitemapLinks([string]$listUrl) {
  $u = [Uri]$listUrl; $site = $u.Scheme + "://" + $u.Host
  $prefix = ($site + $u.AbsolutePath) -replace '\.html?$', '' -replace '/$', ''
  $maps = @()
  try { $rb = Get-Url "$site/robots.txt"; $maps = @([regex]::Matches($rb, '(?im)^sitemap:\s*(\S+)') | ForEach-Object { $_.Groups[1].Value }) } catch { }
  if (-not $maps.Count) { $maps = @("$site/sitemap.xml") }
  $entries = New-Object System.Collections.ArrayList; $visited = 0
  $queue = New-Object System.Collections.Queue; $maps | Select-Object -First 3 | ForEach-Object { $queue.Enqueue($_) }
  while ($queue.Count -and $visited -lt 8) {
    $m = $queue.Dequeue(); $visited++
    if (-not (Test-Robots $m)) { continue }
    try { $x = Get-Url $m } catch { continue }
    if ($x -match '<sitemapindex') {
      $children = @([regex]::Matches($x, '<loc>\s*([^<]+?)\s*</loc>') | ForEach-Object { $_.Groups[1].Value })
      $pref = @($children | Where-Object { $_ -match '(?i)(news|press|media|release)' }); if (-not $pref.Count) { $pref = $children | Select-Object -First 4 }
      $pref | Select-Object -First 5 | ForEach-Object { $queue.Enqueue($_) }
      continue
    }
    foreach ($b in [regex]::Matches($x, '(?is)<url>(.*?)</url>')) {
      $loc = [regex]::Match($b.Groups[1].Value, '<loc>\s*([^<]+?)\s*</loc>').Groups[1].Value
      $lm  = [regex]::Match($b.Groups[1].Value, '<lastmod>\s*([^<]+?)\s*</lastmod>').Groups[1].Value
      $l = [Net.WebUtility]::HtmlDecode($loc)
      $last = ($l.TrimEnd('/') -split '/')[-1]
      if ($u.AbsolutePath -eq "/" -and $l -notmatch '(?i)/(press|news|release|media|stories)') { continue }   # whole-domain source: only news-like pages
      if ($l.StartsWith($prefix + "/") -and $l.TrimEnd('/') -ne $prefix -and $last -notmatch '^(index\.html?|default\.aspx?)$') {
        # numeric sort key: longest digit run in the URL (article IDs / dates usually increase over time)
        $nums = @([regex]::Matches($l.Substring($prefix.Length), '\d+') | ForEach-Object { $_.Value })
        $key = ($nums -join '').PadLeft(20, '0')
        [void]$entries.Add([pscustomobject]@{ url = $l; lastmod = $lm; key = $key })
      }
    }
  }
  # newest first: by lastmod when present, otherwise by the numbers in the URL
  return @($entries | Sort-Object -Property @{ Expression = { $_.lastmod }; Descending = $true }, @{ Expression = { $_.key }; Descending = $true } | Select-Object -First 60 | ForEach-Object { $_.url })
}

function Get-AnchorCandidates([string]$html, [string]$listUrl) {
  $base = [Uri]$listUrl
  $cands = New-Object System.Collections.ArrayList; $hrefSeen = @{}
  foreach ($m in [regex]::Matches($html, '(?is)<a\b[^>]*href\s*=\s*["'']([^"''#]+)["''][^>]*>(.*?)</a>')) {
    $text = Remove-Html $m.Groups[2].Value
    if ($text.Length -lt 25 -or $text.Length -gt 400) { continue }
    try { $abs = ([Uri]::new($base, [Net.WebUtility]::HtmlDecode($m.Groups[1].Value))).AbsoluteUri } catch { continue }
    $u = [Uri]$abs
    if ($u.Host -ne $base.Host -or $abs.TrimEnd('/') -eq $listUrl.TrimEnd('/')) { continue }
    if ($u.AbsolutePath -notmatch '(?i)(press|news|release|media|stories|article)') { continue }
    if ($u.AbsolutePath -match '(?i)\.(pdf|jpg|png|zip)$' -or $text -match '(?i)^(read more|learn more|view all|see all|more news)') { continue }
    if ($hrefSeen.ContainsKey($abs)) { continue }; $hrefSeen[$abs] = $true
    [void]$cands.Add(@{ url = $abs; title = $text })
  }
  return ,$cands
}

# ---------- collectors ----------
function Invoke-Rss($src) {
  $xmlText = Get-Url $src.url
  [xml]$x = $xmlText
  $entries = @()
  if ($x.rss) { $entries = @($x.rss.channel.item) } elseif ($x.feed) { $entries = @($x.feed.entry) } elseif ($x.RDF) { $entries = @($x.RDF.item) }
  $n = 0
  foreach ($e in $entries) {
    if (-not $e) { continue }
    $title = if ($e.title.'#text') { $e.title.'#text' } else { [string]$e.title }
    $link  = if ($e.link.href) { $e.link.href } elseif ($e.link -is [array]) { [string]$e.link[0] } else { [string]$e.link }
    $desc  = if ($e.description.'#cdata-section') { $e.description.'#cdata-section' } elseif ($e.description) { [string]$e.description } elseif ($e.summary) { [string]$e.summary } else { "" }
    $date  = if ($e.pubDate) { [string]$e.pubDate } elseif ($e.published) { [string]$e.published } elseif ($e.updated) { [string]$e.updated } else { "" }
    $publisher = ""
    if ($e.source) { $publisher = if ($e.source.'#text') { $e.source.'#text' } else { [string]$e.source } }
    if (Add-Item $src $link (Remove-Html $title) (Remove-Html $desc) $date $publisher) { $n++ }
  }
  return $n
}

function Invoke-Newsroom($src) {
  if (-not (Test-Robots $src.url)) { throw "BLOCKED_ROBOTS" }
  $html = Get-Url $src.url
  # Prefer an advertised RSS/Atom feed if the page has one
  $feed = [regex]::Match($html, '(?is)<link[^>]+type\s*=\s*["'']application/(rss|atom)\+xml["''][^>]*href\s*=\s*["'']([^"'']+)["'']')
  if ($feed.Success) {
    $feedUrl = ([Uri]::new([Uri]$src.url, [Net.WebUtility]::HtmlDecode($feed.Groups[2].Value))).AbsoluteUri
    $sourceStatus[$src.id].method = "RSS (discovered on page)"; $sourceStatus[$src.id].discoveredFeed = $feedUrl
    $copy = $src.PSObject.Copy(); $copy.url = $feedUrl
    return (Invoke-Rss $copy)
  }
  $sourceStatus[$src.id].method = "HTML link discovery"
  $cands = Get-AnchorCandidates $html $src.url
  # Fallback 1: the list page loads its items from its own public JSON data file(s)
  if ($cands.Count -lt 3) {
    $base = [Uri]$src.url
    $jsonRefs = @([regex]::Matches($html, '["'']([^"''\s<>]+\.json(\?[^"''\s<>]*)?)["'']') | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique | Select-Object -First 6)
    foreach ($j in $jsonRefs) {
      try { $ju = ([Uri]::new($base, $j)).AbsoluteUri } catch { continue }
      if (([Uri]$ju).Host -ne $base.Host -or -not (Test-Robots $ju)) { continue }
      try { $jt = [regex]::Unescape((Get-Url $ju)) } catch { continue }
      $jc = Get-AnchorCandidates $jt $src.url
      if ($jc.Count -ge 3) {
        # data files are not always in date order: newest first by the article number in the URL
        $sorted = @($jc | Sort-Object -Descending -Property @{ Expression = { (@([regex]::Matches($_.url, '\d+') | ForEach-Object { $_.Value }) -join '').PadLeft(20, '0') } })
        $cands = New-Object System.Collections.ArrayList; foreach ($x in $sorted) { [void]$cands.Add($x) }
        $sourceStatus[$src.id].method = "Page data file (JSON) - list page is JavaScript-rendered"; break
      }
    }
  }
  # Fallback 2: the site's own sitemap (standard, permitted metadata)
  if ($cands.Count -lt 3) {
    $sm = Get-SitemapLinks $src.url
    if ($sm.Count) {
      $sourceStatus[$src.id].method = "Sitemap (list page is JavaScript-rendered)"
      $cands = New-Object System.Collections.ArrayList
      foreach ($l in $sm) { [void]$cands.Add(@{ url = $l; title = "" }) }
    } else { $sourceStatus[$src.id].method = "HTML link discovery (no article links found - page may need a browser; add an RSS feed or wire source)" }
  }
  $sourceStatus[$src.id].linksFound = $cands.Count
  $n = 0; $fetched = 0
  foreach ($c in $cands) {
    if ($seen.ContainsKey($c.url)) { continue }
    if ($fetched -ge $MaxArticlesPerSource) { break }
    if (-not (Test-Robots $c.url)) { continue }
    $fetched++
    try {
      $page  = Get-Url $c.url
      $title = Get-Meta $page "og:title"; if (-not $title) { $title = $c.title }
      if (-not $title) { $title = Remove-Html ([regex]::Match($page, '(?is)<title[^>]*>(.*?)</title>').Groups[1].Value) }
      $desc  = Get-Meta $page "og:description"; if (-not $desc) { $desc = Get-Meta $page "description" }
      $body  = [regex]::Match($page, '(?is)<(article|main)\b.*?</\1>').Value; if (-not $body) { $body = $page }
      $text  = Remove-Html $body
      if ($desc -and -not $text.StartsWith($desc)) { $text = $desc + " " + $text }
      $date  = Find-Date $page $text
      if (-not $date -and $c.url -match '/(20\d{2})/(0[1-9]|1[0-2])/') { $date = "$($Matches[1])-$($Matches[2])-01" }   # month from URL path (day unknown)
      if ($text.Length -lt 300) { continue }   # listing / navigation page, not an article
      $iso = ConvertTo-IsoDate $date
      if ($iso -and [datetime]::Parse($iso).ToUniversalTime() -lt $nowUtc.AddDays(-$KeepDays)) { $seen[$c.url] = $true; [void]$skippedOld.Add($c.url); continue }   # archive item - not stored, not refetched
      if (Add-Item $src $c.url $title $text $date "") { $n++ }
    } catch { Write-Log ("   article failed: {0} ({1})" -f $c.url, $_.Exception.Message) }
  }
  return $n
}

# ---------- run ----------
$run = [pscustomobject]@{ started = $runStamp; finished = ""; ok = 0; failed = 0; blocked = 0; newItems = 0 }
foreach ($src in $config.sources) {
  if (-not $src.enabled) { continue }
  if ($src.url -notmatch '^https?://') { $src.url = "https://" + $src.url.TrimStart('/') }
  # per-source monitoring frequency (skip if checked recently, unless -Force)
  $prevSt = $sourceStatus[$src.id]
  if (-not $Force -and $prevSt -and $prevSt.lastRun -and $src.frequencyHours) {
    $age = ($nowUtc - [datetime]::Parse($prevSt.lastRun).ToUniversalTime()).TotalHours
    if ($age -lt ([double]$src.frequencyHours - 0.25)) { Write-Log ("{0}: checked {1:N1} h ago, frequency {2} h - skipped" -f $src.name, $age, $src.frequencyHours); continue }
  }
  if (-not $sourceStatus.ContainsKey($src.id)) { $sourceStatus[$src.id] = [pscustomobject]@{} }
  $st = [pscustomobject]@{ id = $src.id; name = $src.name; url = $src.url; method = $src.method; lastRun = $runStamp; lastOk = $sourceStatus[$src.id].lastOk; status = ""; error = ""; newItems = 0; linksFound = $null; discoveredFeed = $null }
  $sourceStatus[$src.id] = $st
  Write-Log ("{0}  ({1})" -f $src.name, $src.url)
  try {
    $n = if ($src.method -eq "rss") { Invoke-Rss $src } else { Invoke-Newsroom $src }
    $st.status = if ($src.method -ne "rss" -and $st.linksFound -eq 0) { "No articles found" } else { "OK" }
    if ($st.status -eq "OK") { $st.lastOk = $runStamp } else { $st.error = "Page reached, but no article links found (list is probably built by JavaScript and no sitemap/feed was found). Add the company's RSS feed or a press-release wire." }
    $st.newItems = $n; $run.ok++; $run.newItems += $n
    Write-Log ("   OK - {0} new item(s)" -f $n)
  } catch {
    $msg = $_.Exception.Message
    if ($msg -eq "BLOCKED_ROBOTS") { $st.status = "Blocked"; $st.error = "robots.txt disallows this page - not collected. Use the company's RSS feed, a press-release wire, or add items manually."; $run.blocked++ }
    elseif ($msg -match '\(429\)') { $st.status = "Rate-limited"; $st.error = "Site asked us to slow down (HTTP 429). Will retry on the next run."; $run.failed++ }
    elseif ($msg -match '\(403\)|\(401\)') { $st.status = "Blocked"; $st.error = "Site refused automated access ($msg). Not bypassed. Use the company's RSS feed, a press-release wire, or add items manually."; $run.blocked++ }
    else { $st.status = "Failed"; $st.error = $msg; $run.failed++ }
    Write-Log ("   {0}: {1}" -f $st.status, $msg)
  }
}
# ---------- article URLs queued by users in the dashboard ("Add an article manually") ----------
foreach ($m in @($config.manualUrls)) {
  if (-not $m -or -not $m.url -or $seen.ContainsKey($m.url)) { continue }
  $msrc = [pscustomobject]@{ id = "manual"; name = "Manual URL (collector)"; type = $m.type; cat = $m.cat; company = ""; profileIds = @($m.profileId) }
  try {
    if (-not (Test-Robots $m.url)) { Write-Log "Manual URL blocked by robots.txt: $($m.url)"; continue }
    $page = Get-Url $m.url
    $title = Get-Meta $page "og:title"; if (-not $title) { $title = Remove-Html ([regex]::Match($page, '(?is)<title[^>]*>(.*?)</title>').Groups[1].Value) }
    $desc = Get-Meta $page "og:description"
    $body = [regex]::Match($page, '(?is)<(article|main)\b.*?</\1>').Value; if (-not $body) { $body = $page }
    $text = Remove-Html $body; if ($desc -and -not $text.StartsWith($desc)) { $text = $desc + " " + $text }
    if (Add-Item $msrc $m.url $title $text (Find-Date $page $text) "") { $run.newItems++; Write-Log "Manual URL collected: $($m.url)" }
  } catch { Write-Log ("Manual URL failed: {0} ({1})" -f $m.url, $_.Exception.Message) }
}
$run.finished = (Get-Date).ToUniversalTime().ToString("o")

$runs = @(); if ($prev -and $prev.runs) { $runs = @($prev.runs) }
$runs = @($run) + $runs | Select-Object -First 50
$out = [pscustomobject]@{ generatedAt = $run.finished; collectorVersion = "0.2"; userAgent = $UA; runs = $runs; sources = $sourceStatus; items = $items; skippedOld = @($skippedOld | Select-Object -Last 3000) }
$json = $out | ConvertTo-Json -Depth 8 -Compress
[IO.File]::WriteAllText($outPath, "window.CI_COLLECTED = " + $json + ";", (New-Object Text.UTF8Encoding $false))
Write-Log ("Done. {0} OK, {1} blocked, {2} failed, {3} new items, {4} items stored -> {5}" -f $run.ok, $run.blocked, $run.failed, $run.newItems, $items.Count, $outPath)

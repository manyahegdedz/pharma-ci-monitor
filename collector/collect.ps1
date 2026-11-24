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
# SEC contact email: config\sec-contact.txt (written by the dashboard; kept out of git)
$secFile = Join-Path $Root "config\sec-contact.txt"
if (-not $config.secContact -and (Test-Path $secFile)) { $config | Add-Member -NotePropertyName secContact -NotePropertyValue ((Get-Content $secFile -Raw).Trim()) -Force }

# ---------- load previous output (accumulate history) ----------
$prev = $null
if (Test-Path $outPath) {
  $raw = Get-Content $outPath -Raw -Encoding UTF8
  $json = $raw -replace '^\s*window\.CI_COLLECTED\s*=\s*', '' -replace ';\s*$', ''
  try { $prev = $json | ConvertFrom-Json } catch { Write-Log "Previous data file unreadable - starting fresh." }
}
$items = New-Object System.Collections.ArrayList
$seen  = @{}
$byUrl = @{}   # url -> stored item (to detect edits to recent official documents)
if ($prev -and $prev.items) {
  $cutoff = $nowUtc.AddDays(-$KeepDays)
  foreach ($it in $prev.items) {
    if ([datetime]::Parse($it.fetched).ToUniversalTime() -ge $cutoff) { [void]$items.Add($it); $seen[$it.url] = $true; $byUrl[$it.url] = $it }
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

# An official document we already stored was edited (e.g. corrected results, added data): keep the previous version
# so the dashboard can show previous vs current. Only sentence-level changes count, not page furniture.
function Get-SentenceSet([string]$t) { $h = @{}; foreach ($s in ([regex]::Split(($t -replace '\s+', ' '), '(?<=[.!?])\s+'))) { if ($s.Length -gt 40) { $h[$s.Trim()] = $true } }; return $h }
function Update-Item($old, [string]$title, [string]$text) {
  if (-not $text -or $text.Length -lt 300) { return $false }
  if ($text.Length -gt 20000) { $text = $text.Substring(0, 20000) }
  $a = Get-SentenceSet ([string]$old.text); $b = Get-SentenceSet $text
  $diff = @($b.Keys | Where-Object { -not $a.ContainsKey($_) }).Count + @($a.Keys | Where-Object { -not $b.ContainsKey($_) }).Count
  if ($diff -eq 0 -and ([string]$old.title).Trim() -eq $title.Trim()) { return $false }
  $removed = @($a.Keys | Where-Object { -not $b.ContainsKey($_) }).Count
  if ($removed -eq 0 -and ([string]$old.title).Trim() -eq $title.Trim()) { if ($text.Length -gt ([string]$old.text).Length) { $old.text = $text }; return $false }   # more of the same page, not an edit
  $v = if ($old.versions) { [int]$old.versions + 1 } else { 2 }
  foreach ($kv in @(@("prevTitle", [string]$old.title), @("prevText", [string]$old.text), @("prevFetched", [string]$(if ($old.updatedAt) { $old.updatedAt } else { $old.fetched })), @("updatedAt", $runStamp), @("versions", $v))) {
    $old | Add-Member -NotePropertyName $kv[0] -NotePropertyValue $kv[1] -Force
  }
  $old.title = $title.Trim(); $old.text = $text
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
  $n = 0; $fetched = 0; $rechecked = 0
  foreach ($c in $cands) {
    if ($seen.ContainsKey($c.url)) {
      # re-read up to 3 recent (21 days) official documents per source to catch edits
      $old = $byUrl[$c.url]
      if ($old -and $rechecked -lt 3 -and $old.published -and ([datetime]::Parse($old.published).ToUniversalTime() -gt $nowUtc.AddDays(-21)) -and (Test-Robots $c.url)) {
        $rechecked++
        try {
          $page = Get-Url $c.url
          $t2 = Get-Meta $page "og:title"; if (-not $t2) { $t2 = $old.title }
          $d2 = Get-Meta $page "og:description"; if (-not $d2) { $d2 = Get-Meta $page "description" }
          $b2 = [regex]::Match($page, '(?is)<(article|main)\b.*?</\1>').Value; if (-not $b2) { $b2 = $page }
          $x2 = Remove-Html $b2; if ($d2 -and -not $x2.StartsWith($d2)) { $x2 = $d2 + " " + $x2 }
          if (Update-Item $old $t2 $x2) { $n++; $sourceStatus[$src.id].updatedDocs = 1 + [int]$sourceStatus[$src.id].updatedDocs; Write-Log ("   updated document: {0}" -f $c.url) }
        } catch { }
      }
      continue
    }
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

# ---------- SEC EDGAR: official filings of US-listed companies (8-K / 6-K press-release exhibits) ----------
# The SEC allows automated access when the request names who is asking (a contact email), at most 10 requests
# a second. The contact email is set in the dashboard (Settings > General) and written to config\profiles.json.
function Get-SecText([string]$url) {
  $u = [Uri]$url
  if ($lastHit.ContainsKey($u.Host)) { $wait = 250 - ((Get-Date) - $lastHit[$u.Host]).TotalMilliseconds; if ($wait -gt 0) { Start-Sleep -Milliseconds ([int]$wait) } }
  $lastHit[$u.Host] = Get-Date
  $r = Invoke-WebRequest -UseBasicParsing -Uri $url -Headers @{ "User-Agent" = "Pharma-CI-Monitor/0.2 $($config.secContact)"; "Accept-Encoding" = "gzip, deflate" } -TimeoutSec 30
  $bytes = $r.RawContentStream.ToArray(); $txt = [Text.Encoding]::UTF8.GetString($bytes)
  if ($txt.Contains([char]0xFFFD)) { $txt = [Text.Encoding]::GetEncoding(1252).GetString($bytes) }   # older filings are Windows-1252, not UTF-8
  # old-style numeric quotes (&#147; &#148; &#146; …) are Windows-1252 code points, not real characters
  $txt = $txt -replace '&#(147|148);', '"' -replace '&#(145|146);', "'" -replace '&#150;', '-' -replace '&#151;', '-'
  $txt = $txt -replace '[\u0093\u0094]', '"' -replace '[\u0091\u0092]', "'" -replace '[\u0096\u0097]', '-'
  return $txt
}
function Find-SecHeadline([string]$html, [string]$fallback) {
  # the release headline is usually the first bold / centred line of the exhibit
  foreach ($m in [regex]::Matches($html, '(?is)<(b|strong)\b[^>]*>(.*?)</\1>|<(p|div|font|span)\b[^>]*(font-weight:\s*(bold|700)|text-align:\s*center)[^>]*>(.*?)</\3>')) {
    $t = Remove-Html ($m.Groups[2].Value + $m.Groups[6].Value)
    if ($t.Length -ge 30 -and $t.Length -le 300 -and $t -cmatch "[a-z]" -and $t -notmatch '(?i)^(exhibit|press release|news release|for immediate release|contacts?:|media|investors?|united states|securities and exchange commission|form (6|8)-k|current report|report of foreign private issuer|pursuant to|unaudited|signatures?|commission file|the securities|under the|securities exchange act|date of report|check the appropriate box|registrant|address of principal)\b' -and $t -notmatch '(?i)securities exchange act' -and $t -match '[a-z]') { return $t }
  }
  return $fallback
}
function Invoke-Edgar($src) {
  if (-not $config.secContact) { throw "NO_SEC_CONTACT" }
  $j = (Get-SecText $src.url) | ConvertFrom-Json
  $r = $j.filings.recent; $n = 0; $cut = $nowUtc.AddDays(-60); $cik = [int64]$src.cik
  for ($i = 0; $i -lt @($r.form).Count -and $n -lt $MaxArticlesPerSource; $i++) {
    $form = $r.form[$i]; if ($form -notin @("8-K", "6-K")) { continue }
    if ([datetime]::Parse($r.filingDate[$i]) -lt $cut) { break }
    $acc = $r.accessionNumber[$i] -replace '-', ''; $base = "https://www.sec.gov/Archives/edgar/data/$cik/$acc"
    $filingUrl = "$base/$($r.primaryDocument[$i])"
    if ($seen.ContainsKey($filingUrl) -or ($items | Where-Object { $_.url -like "$base/*" } | Select-Object -First 1)) { continue }
    # 8-K: only news-type items - 2.02 results, 7.01 Regulation FD, 8.01 other events (skips governance filings)
    if ($form -eq "8-K" -and $r.items[$i] -and $r.items[$i] -notmatch '2\.02|7\.01|8\.01') { $seen[$filingUrl] = $true; continue }
    try {
      $idx = (Get-SecText "$base/index.json") | ConvertFrom-Json
      $htm = @($idx.directory.item | Where-Object { $_.name -match '(?i)\.html?$' -and $_.name -notmatch '(?i)index' -and $_.name -ne $r.primaryDocument[$i] })
      $ex = @($htm | Where-Object { $_.name -match '(?i)(ex|exhibit|^a|^d|_)[-_]?99[-_.]?1|ex-?99\.?1\b|dex991' }) | Select-Object -First 1
      if (-not $ex) { $ex = @($htm | Where-Object { $_.name -match '(?i)(ex|exhibit|^a|^d)[-_]?99' }) | Select-Object -First 1 }
      if (-not $ex) { $ex = @($idx.directory.item | Where-Object { $_.name -eq $r.primaryDocument[$i] }) | Select-Object -First 1 }
      $docUrl = if ($ex) { "$base/$($ex.name)" } else { $filingUrl }
      $html = Get-SecText $docUrl
      $text = Remove-Html $html
      $text = $text -replace '(?is)^.{0,2500}?(?:Form 20-F or Form 40-F\.?|Indicate by check mark[^.]*\.|Item 9\.01[^.]*\.)\s*(?:Form 20-F\s*\S*\s*Form 40-F\s*\S*)?\s*', ''
      if ($text.Length -lt 300) { $seen[$filingUrl] = $true; continue }
      $title = $null
      if ($text -match '(?i)INDEX TO EXHIBITS\s*1\.\s*(.{20,250}?)\s+\d{1,2}\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d\d') { $title = $Matches[1].Trim() }
      if (-not $title -and $text -match '(?i)Item\s+(8\.01|7\.01|2\.02)\.?\s+[^.]{3,80}\.\s*(.{30,250}?\.)\s') { $title = $Matches[2].Trim() }   # 8-K without a separate release
      if (-not $title) { $title = Find-SecHeadline $html ("{0} {1} filing - {2}" -f $src.company, $form, $r.filingDate[$i]) }
      if (Add-Item $src $docUrl $title $text ($r.filingDate[$i] + "T12:00:00Z") ("SEC EDGAR " + $form)) { $n++ }
      $seen[$filingUrl] = $true
    } catch { Write-Log ("   filing failed: {0} ({1})" -f $filingUrl, $_.Exception.Message) }
  }
  return $n
}

# Fallback for a company newsroom that refuses automated access (HTTP 403 or a bot-check page):
# the site itself is NOT retried or bypassed. Instead its pages are found through Google News limited to
# that company's own site (titles, dates and links only - the same public index any reader can search).
function Test-JobOrFiling([string]$t) {
  # SEC filings and job adverts that a company's own site also publishes
  if ($t -match '(?i)^(Form\s+)?(10-[KQ]|8-K|6-K|20-F|S-\d|DEF 14A)\b|\bfiled \d') { return $true }
  $role = '(?i)\b(Director|Manager|Scientist|Specialist|Liaison|Recruiter|Associate|Engineer|Analyst|Intern(ship)?|Coordinator|Representative|Technician|Consultant|Administrator|Assistant|Lead|Head|Fellow|Planner|Partner|Sr\.?|Senior)\b'
  $news = '(?i)\b(announc\w*|approv\w*|appoint\w*|names?|named|receiv\w*|reports?|results?|data|phase|trial|study|launch\w*|acquir\w*|agreement|collaborat\w*|presents?|granted|met|meets|positive|FDA|EMA|CHMP|quarter)\b'
  if ($t -match $role -and $t -notmatch $news) { return $true }
  if ($t -match '(?i)\s(at|-)\s+(AstraZeneca|Pfizer|BioNTech|Jazz|Zai Lab|Bristol|PharmaMar)\s*$' -and $t -notmatch $news) { return $true }
  if ($t -match ' - [A-Z][a-z]+(\s[A-Z][a-z]+)?, [A-Z]{2}$') { return $true }   # "... - Erie, PA" = job location
  return $false
}
function Invoke-SiteFallback($src) {
  $h = ([Uri]$src.url).Host -replace '^www\.', ''
  $parts = $h.Split('.'); $domain = if ($parts.Count -gt 2) { ($parts[-2..-1]) -join '.' } else { $h }
  $noise = '(?i)\b(jobs?|careers?|job details|vacanc|privacy|cookie|terms of use|sec filings|annual reports?|investor relations$|home$|contact|sitemap|leadership team|board of directors|webcast|presentation|events? calendar|annual general meeting|dividend)\b'
  $n = 0
  foreach ($site in @($h, $domain) | Select-Object -Unique) {
    $q = "site:$site when:30d"
    $copy = $src.PSObject.Copy()
    $copy.url = "https://news.google.com/rss/search?q=" + [Uri]::EscapeDataString($q) + "&hl=en-US&gl=US&ceid=US:en"
    [xml]$x = Get-Url $copy.url
    foreach ($e in @($x.rss.channel.item)) {
      if (-not $e) { continue }
      $title = (Remove-Html ([string]$e.title)) -replace '\s+[-–]\s+[^-–]{2,40}$', ''   # drop the " - Company" suffix Google adds
      if ($title.Length -lt 25 -or $title -match $noise -or (Test-JobOrFiling $title)) { continue }
      if (Add-Item $copy ([string]$e.link) $title "" ([string]$e.pubDate) "Google News (site:$site) - newsroom refuses automated access") { $n++ }
    }
    $sourceStatus[$src.id].method = "Google News, limited to $site (newsroom refuses automated access)"
    if ($n -ge 3) { break }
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
    $n = if ($src.method -eq "rss") { Invoke-Rss $src } elseif ($src.method -eq "edgar") { Invoke-Edgar $src } else {
      try { Invoke-Newsroom $src } catch {
        # 403/401, or a JavaScript bot-check page (shows up as an unfollowable 307/302 redirect)
        if ($src.cat -eq "Company" -and $_.Exception.Message -match '\(40[13]\)|\(30[27]\)|BLOCKED_ROBOTS') {
          Write-Log ("   Newsroom refused automated access ({0}) - using Google News limited to the company's site" -f $_.Exception.Message)
          $st.linksFound = $null; Invoke-SiteFallback $src
        } else { throw }
      }
    }
    $st.status = if ($src.method -ne "rss" -and $st.linksFound -eq 0) { "No articles found" } else { "OK" }
    if ($st.status -eq "OK") { $st.lastOk = $runStamp } else { $st.error = "Page reached, but no article links found (list is probably built by JavaScript and no sitemap/feed was found). Add the company's RSS feed or a press-release wire." }
    $st.newItems = $n; $run.ok++; $run.newItems += $n
    Write-Log ("   OK - {0} new item(s)" -f $n)
  } catch {
    $msg = $_.Exception.Message
    if ($msg -eq "NO_SEC_CONTACT") { $st.status = "Needs contact email"; $st.error = "SEC EDGAR asks automated readers for a contact email - set it in the dashboard (Settings > General)."; $run.failed++ }
    elseif ($msg -eq "BLOCKED_ROBOTS") { $st.status = "Blocked"; $st.error = "robots.txt disallows this page - not collected. Use the company's RSS feed, a press-release wire, or add items manually."; $run.blocked++ }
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

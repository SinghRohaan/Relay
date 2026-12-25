# npm run key: a small window for the Sarvam key. It is hidden while you type, saved only to .env on this computer, and never printed.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$file = Join-Path (Split-Path $PSScriptRoot) '.env'
$ink = [System.Drawing.Color]::FromArgb(6, 36, 27); $grey = [System.Drawing.Color]::FromArgb(90, 100, 96)

$w = New-Object System.Windows.Forms.Form -Property @{ Text = 'Relay'; ClientSize = '440,300'; StartPosition = 'CenterScreen'; FormBorderStyle = 'FixedDialog'; MaximizeBox = $false; MinimizeBox = $false; TopMost = $true; BackColor = 'White'; Font = New-Object System.Drawing.Font('Segoe UI', 10) }
function Add-Text($text, $y, $h, $color, $size = 10, $style = 'Regular') { $l = New-Object System.Windows.Forms.Label -Property @{ Text = $text; Location = "24,$y"; Size = "392,$h"; ForeColor = $color; Font = New-Object System.Drawing.Font('Segoe UI', $size, [System.Drawing.FontStyle]$style) }; $w.Controls.Add($l); $l }
$null = Add-Text 'Add your Sarvam key' 20 32 $ink 15 'Bold'
$null = Add-Text "It is saved only in Relay's .env file on this computer. It is not shown, sent to chat or put on GitHub." 56 42 $grey
$link = New-Object System.Windows.Forms.LinkLabel -Property @{ Text = 'Get a key from Sarvam'; Location = '24,104'; Size = '392,22'; LinkColor = [System.Drawing.Color]::FromArgb(15, 122, 80) }
$link.Add_LinkClicked({ Start-Process 'https://indus.sarvam.ai/key-management' }); $w.Controls.Add($link)
$box = New-Object System.Windows.Forms.TextBox -Property @{ Location = '24,134'; Size = '392,28'; UseSystemPasswordChar = $true; MaxLength = 300; AccessibleName = 'Sarvam key' }; $w.Controls.Add($box)
$note = Add-Text 'Next, Relay runs one short voice test. It costs about 0.10 rupees.' 172 44 $grey 9
$save = New-Object System.Windows.Forms.Button -Property @{ Text = 'Save key'; Location = '24,234'; Size = '120,40'; BackColor = $ink; ForeColor = 'White'; FlatStyle = 'Flat' }
$no = New-Object System.Windows.Forms.Button -Property @{ Text = 'Cancel'; Location = '156,234'; Size = '100,40'; FlatStyle = 'Flat'; DialogResult = 'Cancel' }
$w.Controls.AddRange(@($save, $no)); $w.AcceptButton = $save; $w.CancelButton = $no
$save.Add_Click({
  $k = $box.Text.Trim() -replace '^SARVAM_API_KEY=', ''
  if ($k -notmatch '^[\x21-\x7E]{12,300}$' -or $k -match '["''#]') { $note.ForeColor = 'Firebrick'; $note.Text = "That doesn't look like a key. Copy the whole key again, without spaces or quotes."; $box.Focus(); return }
  try {
    $rest = @(if (Test-Path $file) { [IO.File]::ReadAllLines($file) | Where-Object { $_ -notmatch '^\s*SARVAM_API_KEY\s*=' } })
    [IO.File]::WriteAllLines($file, [string[]](@("SARVAM_API_KEY=$k") + $rest)) # UTF-8 without a byte order mark
    $box.Clear(); $w.DialogResult = 'OK'
  } catch { $note.ForeColor = 'Firebrick'; $note.Text = "Couldn't save the file. Close anything that has .env open and try again." }
})
$w.Add_Shown({ $w.Activate(); $box.Focus() })
if ($w.ShowDialog() -eq 'OK') { 'Key saved.'; exit 0 } else { 'Cancelled. Nothing changed.'; exit 2 }

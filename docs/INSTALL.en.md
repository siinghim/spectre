# MARX installation and user guide

**2.6.0-preview.2** · [Download this preview](https://github.com/siinghim/spectre/releases/tag/v2.6.0-preview.2) · [简体中文](https://github.com/siinghim/spectre/blob/v2.6.0-preview.2/docs/INSTALL.zh-CN.md)

To try a lesson without an account, open **Lesson 1** on Android, open `共读练习.html` in the Windows program folder, or run `marx --offline` on Ubuntu. The interface starts in Chinese. Choose **English** near the top. Online conversations and roundtables use a model provider and may incur charges.

## 1　Choose a download

Expand **Assets** under one release. Pick a file starting with `MARX-2.6.0-preview.2-` and ending as shown below.

| Device | File suffix | What to expect |
| --- | --- | --- |
| Windows 10/11 x64 | `win-x64-setup.exe` | Per-user installer with a Start menu shortcut |
| Windows portable | `win-x64.zip` | Extract the entire archive. Same features as the installer |
| Ubuntu 22.04 / 24.04 x86-64 | `ubuntu-amd64.deb` | Recommended. Includes Node.js and DSH. Allow at least 2 GB of free space |
| Ubuntu bootstrap | `ubuntu-amd64-bootstrap.deb` | Includes offline practice. Downloads dependencies on first interactive use with your consent |
| Android 8.0 or later | `android.apk` | Standalone mobile app. Keep Android System WebView up to date |

Install only one Ubuntu package. Apt may need network access for missing system libraries. GitHub’s **Source code** archives are for developers. Each device stores its own data. There is no automatic sync.

**Check your download.** Get [SHA256SUMS.txt](https://github.com/siinghim/spectre/releases/download/v2.6.0-preview.2/SHA256SUMS.txt) from the same release and run one of the commands below in your download folder. Match the filename and all 64 hexadecimal characters. If they differ, stop and download again from the project page. A checksum can detect corruption. Also check where you got the files.

Windows PowerShell

```powershell
Get-FileHash .\MARX-2.6.0-preview.2-win-x64-setup.exe -Algorithm SHA256
```

Ubuntu (checks the listed files present in this directory)

```sh
sha256sum --ignore-missing -c SHA256SUMS.txt
```

You can check the APK on a computer in the same way before copying it to your phone.

## 2　Install, start and exit

### Windows

1. Allow about 1 GB for the program. Open the installer, review the destination and confirm. The Windows executables in this preview do not carry a publisher signature. If Windows or a workplace policy blocks installation, verify the source and consult your administrator. Keep system protections enabled.
2. Open **MARX 2.6.0-preview.2** from Start. If there is no shortcut, paste `%LOCALAPPDATA%\Programs\MARX\2.6.0-preview.2` into File Explorer’s address bar and run `MARX.exe`.
3. For the portable edition, extract the entire ZIP to a new writable folder with a short path. Keep the DLLs, `runtime` and `node_modules` in place. Both packages include Node.js and DeepSeek Harness (DSH).
4. The desktop window requires .NET Framework 4.6.2 or later and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). You can also double-click `开始共读.cmd` for browser mode. Use one entry point at a time. Close the desktop window to exit, or press **Ctrl+C** in the browser mode terminal.

### Ubuntu

Open a terminal in the download directory. Check that the first command prints `amd64` before installing. If you chose the bootstrap package, replace the filename on the second line with `MARX-2.6.0-preview.2-ubuntu-amd64-bootstrap.deb`.

```sh
dpkg --print-architecture
sudo apt install ./MARX-2.6.0-preview.2-ubuntu-amd64.deb
marx
```

- You can also open **MARX** from the applications menu. Run it as your normal user. The bootstrap edition asks before downloading and verifying Node.js, pnpm and DSH dependencies from nodejs.org and npm. Enter `y` to install or press Enter for offline practice. To install later, run `marx --install-runtime`, then `marx`.
- Leave the terminal open while your browser connects to a random local port. Press **Ctrl+C** to stop the service. If the browser does not open, stop the service and run `marx --no-open`. Use the local URL shown for this session. Keep login URLs private.
- Run `marx --offline` to open the lesson directly. To inspect your local text collection, stop the running service and run `marx --corpus status`.

### Android

1. Download the APK and open it in your file manager. If prompted, allow installation only from the app you are using. You can revoke that permission afterwards. Follow any restrictions on managed devices.
2. Launch **MARX**. Choose **English** or **中文** and adjust the type size with **A− / A+**. The lesson, 34 reading notes, a directory of 64 sites and your notes work offline. Original texts and sites open online in an external browser.
3. For online features, go to **Chat → Set up model**. Enter a model ID available to your account and your own [DeepSeek API key](https://platform.deepseek.com/), then choose **Use**. The phone connects directly to `api.deepseek.com` independently of your desktop account. Keep the key out of messages and notes.
4. A conversation sends your question and up to four preceding exchanges. The phone includes **Roundtable**. Desktop DSH tools, pre-discussion web search, project memory and external text collections are desktop features. The key stays in memory while the app is in the background. Select **Clear key** when finished or press Back until you can confirm **Exit**.
5. Regular chat is temporary. Versions with **Meeting history** save roundtables on the phone. In older versions, choose **Save to notes** before leaving or starting another discussion. Use **Notes → Export .txt** to back up notes. Import appends UTF-8 text up to a total of 100,000 characters.

## 3　Try a question

**Work through the example.** Lesson 1 assumes a daily wage of ¥200 and ¥50 of new value per hour. Eight hours create ¥400, leaving ¥200 of surplus value. The rate of surplus value is 100%. Move the slider to ten hours without changing anything else. Does the rate reach 150%?

**Check the text.** Open **Library & data → Readings** on a computer or **Library** on your phone. Search for “working day”. Open the source to read the surrounding passage. **Read together** puts a question in the draft so you can edit it. Both languages link to the same Chinese editions.

**Ask the model.** On a computer, follow DSH’s initial sign-in prompts. To use your own [API key](https://platform.deepseek.com/), choose DeepSeek API in model settings, enter the key and set a model with tool support as your default. Start a new session with the **MARX** preset. On Android use the setup above. Try this prompt.

> A delivery rider’s pay falls from ¥6 to ¥5 per order. Deliveries rise from three to four per hour. Has hourly pay risen? What else do we need to know if the rider spends two hours a day waiting unpaid?

**Compare explanations.** Open **Roundtable** on the desktop or **Chat → Roundtable** on Android. Choose two to five of the 14 schools. Start with two schools and one round. Look at the evidence each asks for. Two rounds let them respond to one another. Budget for seats × rounds + one moderator call. Three seats over two rounds mean seven calls. Requests already sent may be billed even if you stop.

**Continue a meeting.** In versions with **Meeting history**, open any saved roundtable, optionally add a follow-up question and choose **Add a round**. Each additional round uses one call per seat plus one for the moderator. Back up the discussion with **Export notes** on desktop or **Save to notes** on Android. In older versions, back up before closing or changing topics.

**Preview sources.** On desktop, use **Search now** if available. DSH web search may cost extra. OpenAlex searches academic papers without a key. Only the public keywords go to the selected search service.

**Check the claims.** The rider earns ¥18 and then ¥20 per hour of deliveries. To include waiting time in the hourly average, find out how many hours the rider spends making deliveries each day and whether those hours already include waiting. Try **Resources → Tools** on a computer for input–output calculations and argument checks. Use **Library & data → Data** to look up indicators, inspect sources and export CSV files. All seats use a common model. Check quotations and numbers independently.

## 4　Privacy, updates and troubleshooting

The provider receives submitted questions, relevant conversation history and discussion materials. Desktop messages may also include active memories and tool results. Online searches share query parameters with their respective services. Share only the original installer or archive. Keep used folders, configuration files and personal backups private.

| Device | Backup, update and removal |
| --- | --- |
| Windows | Exit first. Back up `.local-data` and, if present, `.corpus` and `corpus.local.json` in the program folder. Back up any external collection separately. Each version installs in its own directory. Copy your data before first launch if needed. Verify the new version, then remove the old directory and the matching shortcut in `shell:programs`. |
| Ubuntu | Back up `.local-data` and `.corpus` under `~/.local/share/marx/` or, if an absolute `XDG_DATA_HOME` is set, under its `marx/` folder. Stop MARX before copying. Use the same apt command with the newer file. `sudo apt remove gongdu-marx` leaves your user data and any bootstrap runtime in place. |
| Android | Back up roundtables and export notes before updating. Install the newer APK signed with the same certificate over the existing app. Uninstalling or clearing storage deletes local notes and roundtables. Check the source if signatures differ before considering removal. |

- **Windows says the folder already exists** — The installer keeps existing folders intact. Try opening the existing `MARX.exe`. To reinstall the same version, exit, back up your data and move the old folder first.
- **Blank screen or inactive controls on Android** — Update Android System WebView and Chrome, exit completely and reopen.
- **No model response** — Check connectivity, key, model ID, account balance and desktop default model. If the browser page fails, check that the terminal is still running.
- **Bootstrap download failed** — Check access to nodejs.org and registry.npmjs.org, then retry `marx --install-runtime`. Keep the error message if verification fails. Leave checksum checks enabled.
- **Report a problem** — Include your OS version, filename, steps and a redacted error in [Issues](https://github.com/siinghim/spectre/issues). Remove keys, login URLs and private messages.

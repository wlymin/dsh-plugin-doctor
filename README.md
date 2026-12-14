# dsh-plugin-doctor

A plugin health center for **DeepSeek Harness (DSH)**. After every DSH upgrade, plugins break in the same four ways — this finds them and fixes them in one click.

[中文说明](./README.zh-CN.md)

![The panel: market verdict, counters, and one-click actions per plugin](docs/panel.png)

<sub>Screenshot from DSH 0.3.0-rc.1 on Windows; the username in the path is blurred.</sub>

## What it catches

| Symptom | What the panel shows | One-click fix |
| --- | --- | --- |
| A plugin vanished from settings / the market | **Missing files** — declared in the profile but not on disk | Reinstall hint (never fakes a fix) |
| A plugin throws on load and its features are gone | **Load failed** — the runtime's real `fiberPhase: failed` diagnostic | Disable / retry load |
| DSH disabled a plugin after an upgrade | **Incompatible** — which package, which DSH range it wants, which version you run | Update to a compatible version / force enable (version exemption) |
| Updates exist but you don't know which are safe | **Update**, plus “a newer release exists but is incompatible with this DSH” | Update to the newest compatible version |
| You turned something off earlier | **Disabled** | Enable |

Every decision comes from DSH's own `pluginManager` service. The plugin never writes your profile patch, `package.json` or lockfile itself.

### Is the market still reachable?

One extra line at the top of the panel answers the case a plugin list cannot: the market plugin is installed, yet the market page never shows up.

| Verdict | Meaning |
| --- | --- |
| **page available** | The market's plugin row is mounted and its client entry is registered (the entry path is shown) |
| **broken** | The row is load-failed / incompatible / missing files / disabled, so the page cannot appear |
| **page missing** | The row is alive but no client entry is registered, or the entry path returns 404 |
| **not installed** | No market bundle in the profile (add its name to `settings.marketNames` if it was renamed) |
| **cannot tell** | The host exposes no `clientModules` service, or probing is not allowed here |

The check is read-only: it never reinstalls or edits the market plugin.

## Install

### Desktop

1. **Settings → Plugins** (or the plugin market).
2. Install from **local path / local package**, pointing at this directory or a packed `.tgz`.
3. Open **Settings → Plugin Doctor**.

### CLI

```bash
# from npm (once published)
dsh plugin add dsh-plugin-doctor

# from GitHub
dsh plugin add github:wlymin/dsh-plugin-doctor

# local checkout, for development
dsh plugin add link:/absolute/path/to/dsh-plugin-doctor
```

> DSH Desktop locks the profile while it runs, so an external `dsh` command may be refused. Install from the Desktop UI, or quit Desktop first.

## Use

- **Quick check** — local state only (a second or two): load failures, incompatibilities, missing files, disabled bundles, and update results cached within 6 hours.
- **Deep check** — additionally asks the npm registry which versions each installed plugin offers, and which of them accept your DSH version (takes a while).
- **Update / Enable / Disable / Retry load** — each button goes through the official manager and reports DSH's own `application` outcome; the panel says when a restart is required.
- **Copy diagnostics** — a plain-text report for pasting into an issue.

### Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| Automatic checks | on | Background check on an interval (when the host exposes a timer) |
| Interval | 6 hours | 1–168 hours |
| Auto-update allowlist | off / empty | Only allowlisted plugins with a newer version **compatible with this DSH** are updated automatically; everything else is report-only |

State lives in `~/.dsh/dsh-plugin-doctor.json` (override with `DSH_HOME`), never in the profile patch.

### Version exemption (“force enable”)

Since DSH 0.3, a plugin whose `engines.dsh` / DSH peer dependencies do not match the running version is disabled. The panel's **Force enable** button calls the official exemption API (`pluginManager.setVersionExemption`):

> ⚠️ It runs an incompatible plugin anyway and **can crash DSH or lose data**. Use it only when you accept that risk; a restart is usually required.

## Safety boundaries

- The three HTTP routes (`/dsh-plugin-doctor/health|state|command`) require an authenticated session (`auth: 'required'`) and additionally pass the host's connection guard (`connection.requestRejection` / `admit`).
- Plugin Doctor cannot disable or auto-update itself.
- Auto-update only touches the allowlist, and only when DSH accepts the target version as compatible.
- Failures are recorded in the activity log (last 40 entries, visible in the panel).

## Compatibility

- DSH `^0.3.0-rc.1` - verified live on `0.3.0-rc.1` (Windows desktop build): the Settings
  section renders, a fast check completed and reported 18 plugins / 2 failed / 2 missing /
  2 updates, and the report panel reloaded its `lastCheck` from host state.
- Requires the host `pluginManager` and `webServer` services; when they are absent the plugin steps aside quietly and the panel reports the missing service.
- Pure ESM, zero runtime dependencies; the client is a hand-written module bundle, no build step.

## Known limitations

- **Restart DSH once after installing.** The plugin manager answers `restart-required` for a newly installed or relocated package; until that restart `/dsh-plugin-doctor/*` stays 404 and the settings section does not appear. The same holds after an update.
- **While a disabled-but-incompatible package sits in the profile, DSH rejects every new installation** and rolls the whole change back (`installation rejected: … is incompatible with dsh …`). That gate belongs to the host, not to Plugin Doctor; the panel labels such packages **incompatible** and offers an update or a version exemption. Until they are updated, exempted, or removed, nothing else can be installed either.
- **The Electron build ships no usable `dsh` command** (the CLI lives inside `app.asar`). Install from the command line with a standalone `dsh`, or after quitting Desktop.
- A version exemption is bound to one exact version (for example `@scope/name@1.2.3` on `0.3.0-rc.1`); updating the plugin means granting it again.
- **A trap for plugin authors:** Cordis in 0.3.x only understands the array form
  `export const inject = ['webServer']`. With `{ required, optional }` the fiber stays in
  `pending` forever, no route is ever mounted, and nothing is logged. This plugin was
  stuck that way at first.

## Development

```bash
node test/smoke-host.mjs     # host half: fake DSH host, exercises every route
node test/smoke-client.mjs   # client half: fake __ModuleLoader__, mounts the panel
node test/verify-live.mjs    # live check against a running DSH (default http://127.0.0.1:53418)
```

`verify-live.mjs` also accepts `DSH_URL` / `DSH_COOKIE`; an unauthenticated run reporting 401/403 means the route is mounted and the guard is working.

```
package.json          # dsh.bundle / dsh.client declaration, engines.dsh
cordis.patch.yml      # profile patch that mounts the host half
lib/index.js          # host: diagnosis, routes, scheduler, state file
lib/client.js         # client: Settings → Plugin Doctor panel
locale/{zh,en}.json   # plugin detail metadata
assets/icon.svg       # plugin icon (64×64)
docs/panel.png        # panel screenshot used by this README
test/                 # dependency-free smoke tests
```

## License

MIT

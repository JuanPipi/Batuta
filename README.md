# Batuta

A command center for directing several Claude Code sessions at once.

![Batuta with three sessions open](assets/screenshot.png)

*Screenshot with sample data.*

Batuta is a desktop app that runs several Claude Code sessions side by side, lets one of them direct the others, and schedules recurring tasks. It uses your own Claude Code login, so no API key is needed.

*Batuta* is Spanish for a conductor's baton. Each open session is called a *Claudio*.

## What it does

- **Chat and Code.** Chat is for conversation and has no access to your files. Code is Claude Code in its terminal. A chat can switch to code without losing the conversation.
- **The star.** With three or more open, the first one can split work among the others, wait for their replies and give you a single summary.
- **Team.** A team in its own tab: a director with Data, Engine and Tests.
- **Models.** Choose Fable, Opus, Sonnet or Haiku for each Claudio, for new ones and for each scheduled task. Changing it reopens that Claudio with the same conversation.
- **Tutti.** One message to several Claudios at once. Give them different models and compare their answers side by side.
- **Scheduled.** Tasks every few minutes, daily, weekly or just once, with the history and chat of each run.
- **History.** Your Claude Code conversations, with search. One click reopens them.
- **Images.** Paste them, drag them in or pick them with “+ img”, in both Chat and Code.
- **Status.** Chat context, 5-hour and weekly usage, the status of Claude, Cloudflare and GitHub, and your own `/buddy` pet.

## Requirements

- [Claude Code](https://claude.com/claude-code) installed and signed in. It works with your subscription.
- `curl`, which already comes with Windows 10 and 11, macOS and most Linux distributions.

Tested on Windows 11. It should work on macOS and Linux, but that has not been tested yet.

## Install

**Windows:** download `Batuta-Setup` from the [latest release](https://github.com/JuanPipi/Batuta/releases/latest) and open it. The installer is not signed, so Windows may show a SmartScreen warning: choose **More info**, then **Run anyway**. Updates are manual: install the newer version over the old one.

**From source,** on any system, with Node.js 22.12 or newer:

```
git clone https://github.com/JuanPipi/Batuta.git
cd Batuta
npm install
npm start
```

## Configure

This is optional. Restart Batuta after editing the file; if it has a typo, Batuta warns you and keeps a copy. Batuta reads `config.json` from its data folder: `%APPDATA%\Batuta` on Windows, `~/Library/Application Support/Batuta` on macOS and `~/.config/Batuta` on Linux.

```json
{
  "folder": "C:\\projects",
  "services": [
    { "name": "Claude", "statuspage": "https://status.claude.com" },
    { "name": "My server", "url": "https://example.com/health" },
    { "name": "My MCP", "mcp": "server-name" }
  ],
  "team": [
    { "name": "Script", "role": "You write the script." },
    { "name": "Review", "role": "You review pacing and copy.", "model": "haiku" }
  ]
}
```

If you have a `/buddy` pet in Claude Code, yours appears in the Status panel with its own name: it moves when there is work and shakes when someone is waiting for you. Batuta finds it in your saved conversations, so a new pet shows up after you use Claude Code with it. To choose another one, add `"pet": { "name": "Pip", "emoji": "🦊" }`; to hide it, `"pet": false`.

`model` is optional for each team member: `fable`, `opus`, `sonnet` or `haiku`.

`statuspage` is for status pages built with Statuspage. `url` accepts any address that responds successfully when the service is up. `mcp` is the name of an MCP server you already have in Claude Code: it is checked every 5 minutes with `claude mcp get`, without using the model.

## Skill

[`skill/batuta/SKILL.md`](skill/batuta/SKILL.md) teaches Claude Code to direct: how to split the job, brief each session and check what comes back. To use it, copy the `skill/batuta` folder to `~/.claude/skills`. Then ask, for example: *Use Batuta to audit this project: one agent for security, one for reliability, one for the README. Read only.*

## Before you use it

- **It uses your limit.** Every working session consumes your plan. With six already working, the director and Tutti cannot hand out more, and scheduled tasks wait. Messages you type and **Run now** are not limited.
- **It respects your permissions.** Each Code session uses your Claude Code settings. The director can only write to a free session, so it never accepts a permission for you.
- **Scheduled tasks run on their own.** Only while Batuta is open, and anything that needs permission is denied. A task more than 5 minutes late is skipped, and each run stops after 20 minutes.
- **Chat and scheduled tasks ignore the project's own Claude Code settings,** hooks included, because Claude Code cannot ask there whether you trust the folder. Your personal settings still apply. Code sessions do ask.
- **Batuta collects no data.** It has no server of its own and only contacts the services in the Status panel. Your messages, your images and the files Claude reads go to Anthropic, or to the provider you set up, through Claude Code.

## Test

`npm test` runs the quick tests. `npx electron test/e2e.js`, `npx electron test/e2e-direct.js`, `npx electron test/e2e-images.js` and `npx electron test/e2e-tutti.js` use Claude for real and consume a little of your limit.

To build the Windows installer, run `npm run dist`. It ends up in `dist`.

## License

MIT. Independent project, not affiliated with Anthropic. Claude is a trademark of Anthropic.

# Bug Checker

An AI agent that looks for security bugs in the code of a WordPress plugin. It has to quote the exact line for every bug it reports, and a tool checks that the line is really there. Every run is traced with [Sentry](https://sentry.io).

It can work in two ways, so you can compare them:

- **`whole`**: one long chat about the whole plugin
- **`each`**: a fresh, short chat for every function that outsiders can reach

**[Watch two real runs side by side](https://brainiac-star.github.io/bug-checker/)**

> **Warning:** the plugins in `samples/` are made up and unsafe on purpose. Never install them on a real site.

## Run it

You need Node 24 or newer and a free [Groq](https://console.groq.com) key.

```bash
npm install
cp .env.example .env    # then fill in your key
npm run check -- cozy-bookings each
npm run check -- cozy-bookings whole
```

| Part | Choices |
|---|---|
| Sample | `cozy-bookings`, `tiny-club`, `paper-shop` |
| Way of working | `each`, `whole` |
| Model (optional) | `openai/gpt-oss-120b` by default, or another Groq model that can use tools |

At the end it prints how many planted bugs it found, the false alarms, the tokens and the time. Each run is also saved in `runs/`.

`SENTRY_DSN` is optional. Without it, everything works but nothing is traced.

## Replay two runs

```bash
npm run replay -- runs/<first>.json runs/<second>.json
```

This writes `docs/replay.js`. Open `docs/index.html` to watch both runs side by side.

## How it works

| File | What it does |
|---|---|
| `src/agent.ts` | The instructions, the loop, and the agent and tool spans |
| `src/model.ts` | One model call, its span, and waiting for the free plan |
| `src/tools.ts` | What the agent can do. It can read the plugin's folder and nothing else |
| `src/php.ts` | Finds the functions that outsiders can reach |
| `src/score.ts` | Compares the reports with the planted bugs. The place and the kind of bug must both be right |

Run the tests with `npm test`.

## Limits

- It understands only simple PHP: functions that start and end at the edge of the line.
- In `each` mode, a bug that needs two functions together can slip past.
- It raises false alarms. A person has to check every report.
- Check only code that you wrote or are allowed to test.

Built with Claude Code. MIT licence.

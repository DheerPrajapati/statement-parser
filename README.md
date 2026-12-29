# Statement Parser

Imports bank and credit card statements, categorizes each transaction, and learns from your corrections.
Everything runs on your own machine: Postgres in Docker, and a local Qwen model through Ollama.


## Why I built this

I built this mostly to learn and to play around with local models. It was a fun project, and it taught me how to use a lightweight model like Qwen 3.5 (4B) to scan for categories. It probably isn't perfect yet, which is what the upvote and downvote buttons are for. Over time, the feedback should make it better and better.

## Features

- Import CSV, OFX, QFX and QBO statements from the browser or the command line, for any number of accounts
- Works out each file's format: columns, date order, decimal style, and which sign means money out
- Shows you a sample to confirm before saving whenever it had to guess
- Skips transactions already imported, even when two statements overlap
- Categorizes with your own merchant rules first, then a local LLM for whatever the rules miss
- 👍/👎 review page: corrections become new rules and few-shot examples for the LLM
- Private by default: no data leaves your machine unless you switch to Claude

## How it works

```
CSV/OFX ──► detect format ──► parser ──► clean description ──► dedup ──► Postgres
                                                     │
                   merchant rules (aliases) ◄────────┤
                   LLM fallback (Ollama/Claude) ◄────┤
                                                     │
                   review page ──► labels ──► new aliases + examples
```

## Supported files

| File | How it's read |
| ---- | ------------- |
| OFX, QFX, QBO | Versions 1.x (SGML) and 2.x (XML). One account per file. |
| Capital One card CSV | A strict parser for that exact layout. |
| Any other CSV | Columns are found by header name, or by content if there is no header. Commas, semicolons, tabs and pipes all work. |
| CSV with unknown headers | The LLM picks the columns from the first 12 rows. The answer is checked against the data and you confirm it before anything is saved. |

Tests cover the layouts used by Chase, Amex, Discover, Apple Card, Citi, Capital One 360, Bank of America and Wells Fargo.

Not supported: PDF, Excel, and currency conversion. Overlapping imports are matched by the bank's transaction ID (OFX) or by date, amount and description (CSV). If a bank words descriptions differently in its CSV and OFX exports, stick to one format for that account.

## Tech stack

| Part      | Tools                                                     |
| --------- | --------------------------------------------------------- |
| Frontend  | Next.js 16, React 19, Tailwind CSS 4                      |
| API       | Hono on Node                                              |
| Database  | Postgres 17 + pgvector (Docker), Drizzle ORM              |
| LLM       | Ollama (Qwen 3.5) by default, Claude optional             |
| Tests     | Vitest                                                    |

## Getting started

### Prerequisites

Node 20+, pnpm, Docker Desktop and [Ollama](https://ollama.com/download).

### Setup

```bash
pnpm install

# Database
cp backend/.env.example backend/.env   # then set a password in both lines
pnpm db:up
cd backend && pnpm db:migrate && pnpm db:seed && cd ..

# Local LLM (about 6.6 GB download)
ollama pull qwen3.5:9b
```

On a Mac with 8 GB of memory, use the smaller model instead: `ollama pull qwen3.5:4b` and set `OLLAMA_MODEL=qwen3.5:4b` in `backend/.env`.

### Run

```bash
pnpm dev:api   # terminal 1: API on http://localhost:4000
pnpm dev       # terminal 2: review page on http://localhost:3000
```

Pick or add an account on the review page, then upload its statement.

### Command line

From `backend/` you can also run each step on its own:

```bash
pnpm parse:preview samples/your-statement.csv checking   # credit_card (default), checking or savings; saves nothing
pnpm import:file samples/your-statement.ofx "Account name"
pnpm categorize                                 # merchant rules
pnpm categorize:llm                             # LLM fallback for whatever the rules missed
pnpm test
```

If a file needs confirming, `import:file` prints a sample and saves nothing. Run it again with `--yes` to save, or `--flip` to swap money in and money out first.

Put your real statements in `backend/samples/`. That folder is in `.gitignore`, so they're never committed.

## Configuration

All settings live in `backend/.env` (copy it from `backend/.env.example`).

| Variable            | Default                  | What it does                         |
| ------------------- | ------------------------ | ------------------------------------ |
| `DATABASE_URL`      | —                        | Postgres connection string           |
| `POSTGRES_PASSWORD` | —                        | Password for the Docker database     |
| `LLM_PROVIDER`      | `ollama`                 | `ollama` or `claude`                 |
| `OLLAMA_MODEL`      | `qwen3.5:9b`             | Which local model to use             |
| `OLLAMA_URL`        | `http://localhost:11434` | Where Ollama is running              |
| `PORT`              | `4000`                   | API port                             |

### Using Claude instead of Ollama (optional)

Set `LLM_PROVIDER=claude` in `backend/.env`, then sign in once with `ant auth login` (or set `ANTHROPIC_API_KEY`). This uses a Claude Console account and is billed per use. Transaction descriptions are sent to Anthropic's API when this is on, and so are the first 12 rows of any CSV whose columns aren't recognized.

## Security note

This is a single-user tool for your own computer. The API has no login, so it only listens on `127.0.0.1`, and so does the database. Don't expose either to a network.

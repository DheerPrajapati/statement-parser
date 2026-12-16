# Statement Parser

Imports credit card statements, categorizes each transaction, and learns from your corrections.
Everything runs on your own machine: Postgres in Docker, and a local Qwen model through Ollama.

_[TODO: screenshot of the review page — save it as `docs/review-page.png` and link it here:]_
<!-- ![Review page](docs/review-page.png) -->

## Why I built this

I built this mostly to learn and to play around with local models. It was a fun project, and it taught me how to use a lightweight model like Qwen 3.5 (4B) to scan for categories. It probably isn't perfect yet, which is what the upvote and downvote buttons are for. Over time, the feedback should make it better and better.

## Features

- Import Capital One CSV statements from the browser or the command line
- Skips transactions already imported, even when two statements overlap
- Categorizes with your own merchant rules first, then a local LLM for whatever the rules miss
- 👍/👎 review page: corrections become new rules and few-shot examples for the LLM
- Private by default: no data leaves your machine unless you switch to Claude

## How it works

```
CSV ──► parser ──► clean description ──► dedup ──► Postgres
                                                     │
                   merchant rules (aliases) ◄────────┤
                   LLM fallback (Ollama/Claude) ◄────┤
                                                     │
                   review page ──► labels ──► new aliases + examples
```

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

Upload a Capital One CSV on the review page.

### Command line

From `backend/` you can also run each step on its own:

```bash
pnpm parse:preview samples/your-statement.csv   # see what the parser reads, without saving
pnpm import:csv samples/your-statement.csv
pnpm categorize                                 # merchant rules
pnpm categorize:llm                             # LLM fallback for whatever the rules missed
pnpm test
```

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

Set `LLM_PROVIDER=claude` in `backend/.env`, then sign in once with `ant auth login` (or set `ANTHROPIC_API_KEY`). This uses a Claude Console account and is billed per use. Transaction descriptions are sent to Anthropic's API when this is on.

## Security note

This is a single-user tool for your own computer. The API has no login, so it only listens on `127.0.0.1`, and so does the database. Don't expose either to a network.

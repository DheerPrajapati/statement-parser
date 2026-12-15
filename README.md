# Statement Parser

Imports credit card statements, categorizes each transaction, and learns from your corrections.
Everything runs on your own machine: Postgres in Docker, and a local Qwen model through Ollama.

## Setup

You need Node 20+, pnpm, Docker Desktop and [Ollama](https://ollama.com/download).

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

## Run

```bash
pnpm dev:api   # terminal 1: API on http://localhost:4000
pnpm dev       # terminal 2: review page on http://localhost:3000
```

Upload a Capital One CSV on the review page. Each transaction is categorized by your merchant rules first, then by the local LLM, and your 👍/👎 corrections become new rules and examples.

From `backend/` you can also run each step on its own:

```bash
pnpm import:csv samples/your-statement.csv
pnpm categorize       # merchant rules
pnpm categorize:llm   # LLM fallback for whatever the rules missed
pnpm test
```

## Using Claude instead of Ollama (optional)

Set `LLM_PROVIDER=claude` in `backend/.env`, then sign in once with `ant auth login` (or set `ANTHROPIC_API_KEY`). This uses a Claude Console account and is billed per use.

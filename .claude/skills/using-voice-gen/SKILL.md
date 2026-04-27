---
name: using-voice-gen
description: Use when the user wants to generate TTS audio (any language MiniMax supports — Chinese, English, Japanese, etc.) in this voice-gen repo — writing scripts/copy, running synth via the CLI, batch generating from input/, or configuring MiniMax credentials and voice IDs. Covers script authoring conventions, single vs batch synthesis commands, the input/ → output/ contract, and .env / synth.json setup.
---

# Using voice-gen

## What this is

This repo's only business is audio synthesis: record a mic sample → clone the voice on MiniMax → synthesize new audio with that voice via the `synth` CLI.

## Prerequisites (one-time)

1. `brew install ffmpeg && npm install`
2. `cp .env.example .env`, then fill `MINIMAX_API_KEY` (defaults: `MINIMAX_BASE_URL=https://api.minimaxi.com`)
3. Have a cloned voice. If not yet:
   - `node src/cli.js record --duration 60 --output samples/me.wav`
   - `node src/cli.js clone --file samples/me.wav --voice-id myvoice001 --preview "试听"`
   - Reuse `myvoice001` (or whatever id you chose) in every synth call.

Voice clones expire after **7 days** of inactivity — synth at least once after cloning.

## 1. Writing the script (the text to be spoken)

Treat each piece of audio as one **MiniMax t2a request body in JSON**. The script lives in the JSON's `text` field. Don't invent a separate "script format" — the JSON config IS the script.

Two shapes, pick by use case:

### Single clip → one JSON file (or pure CLI flags)

`synth.example.json` is the canonical template. Copy it, edit `text` and `voice_setting.voice_id`:

```json
{
  "model": "speech-2.8-hd",
  "language_boost": "auto",
  "text": "今天天气真好，出门走走吧。",
  "voice_setting": { "voice_id": "myvoice001", "speed": 1.0, "vol": 1.0, "pitch": 0, "emotion": "calm" },
  "audio_setting": { "audio_sample_rate": 32000, "bitrate": 128000, "format": "mp3", "channel": 1 }
}
```

For long text, keep it in a `.txt` file and pass `--text-from-file path/to/script.txt` so JSON stays readable.

### Many clips → one JSON file per clip in `input/`

For multi-clip jobs (chaptered narration, per-section audio, dialogue lines, etc.): split the script into ordered files. **Filename determines output order and the output basename**, so use a sortable convention:

- `input/01_intro.json`
- `input/02_overview.json`
- `input/03_details.json`

Each file is a full t2a request body. Common fields (`voice_id`, `model`, `audio_setting`) can be repeated, OR overridden globally with CLI flags on `synth batch` (see §2). The per-file `text` is the only thing that has to differ.

**Script-writing tips that matter for TTS quality:**
- Use the script's natural punctuation — that's where MiniMax pauses. Chinese: `，。！？`; English: `, . ! ?`; Japanese: `、。！？`. Mixing half-width and full-width in one sentence often produces unnatural pauses.
- Set `language_boost` to match the dominant language (`Chinese` / `English` / `Japanese` / `Cantonese` / `Spanish` / ... or `auto`). It biases pronunciation/prosody and matters most for code-switched text or names.
- For mixed-language clips (e.g. Chinese narration with English product names), `auto` usually works; if pronunciation drifts, force it to the dominant language and spell the foreign word phonetically only as a last resort.
- Spell out things you want read a specific way: `2026` → `二零二六` / `twenty twenty-six`; `3.14` → `three point one four` / `三点一四`; units, abbreviations, URLs, version numbers all benefit.
- Keep one clip under ~1500 chars (or comparable token count for non-CJK); split long narration across files.
- Pick `emotion` per clip if tone changes (`calm` / `happy` / `whisper` / etc., see `synth create --help`). Emotion labels work across languages.

### Multi-role review (run as soon as the draft exists)

Review is a **script-production step**, not a pre-synthesis safety check. The moment a draft is written — before any pacing/breath polish, before anything is sent to MiniMax — have multiple sub-agents critique it from distinct angles in parallel. The point is to fix the script *as a script*; pacing and synthesis come after.

**Workflow — propose, confirm, dispatch:**

1. **AI proposes the roles, the user confirms.** Don't pick the panel unilaterally. Read the draft, infer its purpose (教学 / 营销 / 旁白 / 冥想 / 公告 / 播客 / etc.), then propose **3–5 candidate roles** with one-line rationales each. Ask the user to accept, drop, swap, or add. Wait for confirmation before dispatching.
2. **Dispatch one sub-agent per confirmed role, in parallel** (single assistant message, multiple `Agent` tool calls — see `superpowers:dispatching-parallel-agents`). Give each agent: the full draft, their role, the listening context (who's listening, on what, for how long), and a request for **concrete line-level edits**, not vibes.
3. **Merge their feedback yourself.** Deduplicate, resolve conflicts (e.g. expert says "more precise", listener says "simpler" — surface the trade-off), present a consolidated diff back to the user. Apply only after they sign off.
4. **Iterate if needed**, then move on to the natural-delivery polish below. Don't add `<#x#>` markers or fiddle with `voice_setting` until the words themselves are settled — pacing decisions depend on the final wording.

**Example role menus** (adapt; don't ship these verbatim):

| Script type | Likely roles to propose |
|---|---|
| Educational / tutorial | target learner, subject-matter expert, narrator, editor |
| Marketing / product | target customer, brand-voice guardian, copy editor, narrator |
| Story / podcast | listener, narrator (reading aloud), pacing/dramaturgy, fact-checker |
| Meditation / ASMR | listener (in target state), narrator, pacing/breath coach |
| Multilingual | one localization reviewer per language, plus the general roles above |

The narrator/voice-actor role is almost always worth including — they catch tongue-twisters, awkward enjambment, and lines that don't fit one breath. Don't skip the panel "because the script is short": two reviewers in parallel cost essentially nothing and routinely change the final cut.

### Polish for natural delivery (after review, before synthesis)

TTS sounds robotic mostly because the script wasn't written for the ear. Levers in order of impact:

1. **Punctuation = pacing.** Short sentences. Comma where you'd take a small breath, period (`。` / `.`) where you'd take a real one. A run-on paragraph will be spoken as a run-on. Use `……` / `...` for trailing-off, `——` / `—` for a thinking dash.
2. **Explicit pauses with `<#x#>`.** MiniMax t2a honors a silence marker `<#x#>` where `x` is seconds (typical range `0.01`–`9.99`). Use it sparingly for things punctuation can't express:
   - Before a punchline or key term: `秘诀很简单<#0.5#>就是练习。` / `The trick is simple<#0.5#>practice.`
   - Paragraph / scene boundary: `<#0.8#>` to `<#1.2#>`
   - Trailing breath at clip end: end the `text` with `<#0.3#>` to avoid an abrupt cutoff.
   - If a particular model version ignores the marker, fall back to extra punctuation (`……`) or split into separate clips that you concatenate later (outside this repo).
3. **Tone via `voice_setting`.** Set per clip — don't reuse one block of voice_setting blindly across a whole batch:
   - `emotion`: deliberate per-clip choice. Calm exposition, happy intro, whisper for an aside.
   - `speed`: `1.0` default. `0.9` reads more deliberate / authoritative; `1.1` lighter / faster. Drift past ±0.2 and it sounds unnatural.
   - `pitch` / `vol`: leave at default unless you have a specific reason — small nudges are enough.
4. **Write breath into the prose.** For narration meant to feel human, don't write "我去了我看见了我离开了" — write "我去了。<#0.3#>我看见了。<#0.4#>我离开了。" Same in any language: a real speaker breathes between thoughts; the script has to give the model permission to do the same.
5. **Iterate by ear.** The first synthesis is a draft. Re-run with `--overwrite` after fixing the spots that stumbled. Two or three passes is normal to land natural pacing.

## 2. Running synthesis

All commands run from repo root. `node src/cli.js` (or `npm start --`) is the entry point.

| Need | Command |
|------|---------|
| One clip end-to-end | `node src/cli.js synth run --config synth.example.json -o output/hello.mp3` |
| One clip, no config file | `node src/cli.js synth run -i myvoice001 -t "你好" -o output/hello.mp3` |
| Override a config field | append CLI flags after `--config` (CLI wins) |
| Batch a directory | `node src/cli.js synth batch --voice-id myvoice001` |
| Preview the batch plan | `... synth batch --voice-id myvoice001 --dry-run` |
| Resume after partial failure | re-run the same `batch` command — existing outputs are skipped |
| List past tasks | `node src/cli.js synth list` (or `--status success` / `--json`) |

Step-by-step variants (`synth create` / `query` / `wait` / `download`) exist if you need to detach from a long task — see `node src/cli.js synth --help`. For everything else, prefer `run` or `batch`.

**Batch defaults worth knowing:**
- Serial (`--concurrency 1`), fail-fast. Use `--continue-on-error` to keep going.
- Existing output files are **skipped** unless `--overwrite`.
- Polling: `--interval 2000` ms, `--timeout 600000` ms — bump timeout for very long clips.

## 3. Input / output locations (the contract)

**Do not invent new paths.** Stick to these so batch + `.gitignore` + the task log all line up:

| Path | Purpose | Tracked by git? |
|------|---------|-----------------|
| `samples/` | raw mic recordings (wav) used for cloning | no (gitignored area, manual) |
| `input/` | batch synth configs (`*.json`, one per clip) | up to you; usually yes |
| `output/` | generated audio (`.mp3` / `.flac` / `.pcm`) | usually no — large binaries |
| `.voice-gen/tasks.jsonl` | append-only task log (task_id / file_id / status) | no (gitignored) |
| `.env` | `MINIMAX_API_KEY`, base URL | **never commit** |

Naming:
- Batch: `input/<name>.json` → `output/<name>.<format>`. The format comes from `audio_setting.format` (or `--format`), default `mp3`.
- Single clip with `synth run`: pass `-o output/<name>.<ext>` explicitly. Without `-o` it falls back to `output/synth-<timestamp>.mp3`.

## 4. Configuration

Three layers, later overrides earlier:

1. **`.env`** — credentials only:
   ```
   MINIMAX_API_KEY=...           # required
   MINIMAX_BASE_URL=https://api.minimaxi.com   # default; override only for region/proxy
   ```
2. **JSON config** (`--config path.json`) — full request body. Use this for anything you'd repeat across runs (model, voice, audio settings, default text).
3. **CLI flags** — override single fields ad hoc. Mapping:

   | CLI flag | JSON path |
   |---|---|
   | `-i, --voice-id` | `voice_setting.voice_id` |
   | `-t, --text` | `text` |
   | `--text-from-file` | reads file, sets `text` |
   | `--text-file-id` | `text_file_id` (MiniMax-uploaded long text) |
   | `--model` | `model` |
   | `--language-boost` | `language_boost` |
   | `--format` / `--rate` / `--bitrate` / `--channels` | `audio_setting.*` |
   | `--speed` / `--vol` / `--pitch` / `--emotion` | `voice_setting.*` |

Run `node src/cli.js synth <subcmd> --help` for the authoritative flag list — it stays in sync with the code; this table can drift.

## Common mistakes

- **Skipping the multi-role review.** Review the draft *as soon as it's written*, before pacing/breath polish or any synthesis. Skipping it means polishing or synthesizing the wrong words.
- **Polishing pacing before the words are settled.** `<#x#>` markers, emotion choices and speed tuning all depend on final wording. Run review first, then polish.
- **Picking the review panel without asking.** Propose roles, get user confirmation, then dispatch. Don't assume.
- **Putting scripts in arbitrary folders.** Batch only scans `input/` (or `--input-dir`). Files outside it are invisible.
- **Forgetting `voice_id`.** Either set it in every JSON, or pass `--voice-id` once on the `batch`/`run` command — the latter is less error-prone for multi-clip jobs.
- **Re-running batch and expecting overwrite.** It skips existing outputs by default; pass `--overwrite` if you actually changed the script.
- **Leaving `2026` / `3.14` raw** when you wanted a specific reading. TTS will guess (and it'll guess differently per language). Spell it out in the script.
- **Run-on prose with no `<#x#>` or paragraph breaks.** The model will read it run-on. Add pauses where a human would breathe.
- **Committing `.env` or `output/`.** `.env` is sensitive; `output/` is large binaries.

## Quick recipes

Multi-clip narration, 12 segments:
```bash
# 1. Write input/01_*.json … input/12_*.json (each = full t2a body, just text differs)
node src/cli.js synth batch --voice-id myvoice001 --dry-run   # sanity check
node src/cli.js synth batch --voice-id myvoice001             # generate output/*.mp3
```

One-off clip with a tweak:
```bash
node src/cli.js synth run --config synth.example.json -t "改一下这句" --emotion happy -o output/v2.mp3
```

Recover a task_id you lost:
```bash
node src/cli.js synth list --status success
```

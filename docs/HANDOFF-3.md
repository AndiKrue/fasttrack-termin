<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
# Handoff 3: state on 4 Dec 2026

Replaces the "until 6 Nov" rules of `HANDOFF-2.md`. The results call (6 Nov 2026 16:00 UTC) is past.
`main` and the tag `hackathon-submission-2026-10-27` remain the judged state; never push to `main`.

## Branches

| Branch | Head | State |
|---|---|---|
| `main` | `a63832a` | Judged state. Do not touch. |
| `post-hackathon` | `7ee9a0f` | **Live since 4 Dec.** `review` merged on the owner's go; app and bot rebuilt. |
| `review` | `a37112e` | Merged into `post-hackathon` (`7ee9a0f`). WO-FT-REVIEW-01 parts 1-5, the /ask draft (off) and the improvements of 4 Dec (list in `docs/wo/CLOSEOUT-WO-FT-REVIEW-01.md`). 69 tests. |
| `voice` | `a09477a` | WO-FT-VOICE-01 part A (server speech via Nightshift) plus the specialty fix. Phone acceptance never reported; not merged. |
| `miniapp-ux` | `1fd52ca` | Its one commit is cherry-picked into `review`. |

Never `git pull` one of these branches from another; each pulls its own `origin/<branch>`.

## Live stack (`docker compose`, from `post-hackathon`)

- `fasttrack-termin-app-1` (127.0.0.1:8765), `fasttrack-termin-bot-1` (@FastTrackTerminBot), `fasttrack-termin-tunnel-1` (quick tunnel; the bot logs the current mini app URL as `[telegram] mini app: ...`).
- App and bot run `7ee9a0f` (rebuilt 4 Dec). Checked on 127.0.0.1:8765: English and German questions, answers in the question's language, no other-specialty rows.
- The public quick tunnel was dead from 17 Nov 2026 14:03 UTC (`cloudflared`: "Unauthorized: Tunnel not found") until 4 Dec, when it was restarted on the owner's go; the bot was restarted and set the menu button to the new URL (in the bot log as `[telegram] mini app: ...`). Checked: a full German question in the mini app through that URL. If it dies again: `docker compose restart tunnel`, then `docker compose restart bot`. A quick tunnel gets a new URL each time; a named Cloudflare tunnel would keep one.
- Test containers: `ft-voice-test` (voice image with the specialty fix, 127.0.0.1:8766, `runs-voice/`) runs; `ft-bot-test` and `ft-tunnel-test` are gone, so the voice phone test needs a test tunnel and the test bot started again.
- Review builds were tested as `ft-review-test` on **127.0.0.1:8767** (image `fasttrack-termin-review`, memory in `runs-review/`), removed after each check. Command: see "Test a review build" below.

## Decisions waiting for the owner

1. **A fixed public URL:** a named Cloudflare tunnel (needs the owner's Cloudflare account) instead of the quick tunnel, which changes its URL on every restart and was silently dead for 17 days.
2. **Firecrawl:** the API answers `402 Payment Required` (out of credits). Every answer then carries the "web search was unavailable" caveat and names no real practices.
3. **/ask protection:** option A, B or C in `docs/wo/WO-FT-ASK-01.md`; the code is in `review` and off by default (`FT_ASK_AUTH`).
4. **Retention of stored questions:** proposal in the same document (30 days); not implemented.
5. **Voice:** phone acceptance of part A, then whether it goes live; part B (bot voice messages) is open.

## Deploy a branch into `post-hackathon` (as done for `review` on 4 Dec)

```sh
cd /c/Tools/fasttrack-termin && git fetch && git checkout post-hackathon && git pull
git merge --no-ff origin/review -m "Merge review: WO-FT-REVIEW-01 and the improvements of 4 Dec"
docker compose run --rm -T --no-deps app sh -c 'pip install -q pytest; env -i PATH="$PATH" HOME=/root python -m pytest -q'
git push origin post-hackathon
docker compose up -d --build app bot
```

Then ask the Köpenick and Pankow questions in the mini app, the web page and the chat. `FT_ASK_AUTH` stays unset unless the owner chose option A or B.

## Test a review build without touching the live stack

```sh
docker build -t fasttrack-termin-review .
MSYS_NO_PATHCONV=1 docker run -d --name ft-review-test --network fasttrack-termin_default \
  --add-host host.docker.internal:host-gateway --env-file .env \
  -e ZETARIS_JDBC_URL=jdbc:zetaris:lightning@host.docker.internal:10000 -e ZETARIS_JDBC_JAR=/zetaris/jdbc \
  -e GOOGLE_MAPS_EMBED_KEY -e FT_PORT=8767 \
  -v 'C:\Tools\fasttrack-termin\runs-review:/app/runs' -v 'C:/Tools/zetaris-platform/jdbc:/zetaris/jdbc:ro' \
  -p 127.0.0.1:8767:8767 fasttrack-termin-review python -m fasttrack.app
```

`MSYS_NO_PATHCONV=1` matters in Git Bash: without it `/zetaris/jdbc` becomes `C:/Program Files/Git/zetaris/jdbc`
and every question fails with "LightningDriver is not found". Send JSON with umlauts as a UTF-8 file
(`curl --data-binary @file.json`), not inline.

Tests in a clean environment (no `.env`):

```sh
docker compose run --rm -T --no-deps -v "$(pwd -W)/tests:/app/tests" -v "$(pwd -W)/fasttrack:/app/fasttrack" \
  -v "$(pwd -W)/data:/app/data" -v "$(pwd -W)/meterless/bridge.ts:/app/meterless/bridge.ts:ro" \
  app sh -c 'pip install -q pytest; env -i PATH="$PATH" HOME=/root python -m pytest -q'
```

## Open work (no owner decision needed)

- H-MEM embedding: still a 64-dimension hash; the filler-word filter and the specialty filter work around it.
- Old memories in the live `runs/hmem` keep the October spelling ("penick", with filler words).
- Seed rows without phone or address (Grok finding 9): deliberately left; invented numbers in SAMPLE data could be dialled.
- HANDOFF-2 known issue 3: whether `enable_thinking=false` reaches the model through Nightshift.
- Zetaris video (HANDOFF-2 task 3) not started.

## Rules (unchanged)

- Commit as `Andreas Krüger <AndiKrue@users.noreply.github.com>` with the trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Stage by name; never commit `.env`, audio, video, `bot-qr.png`, `runs*/`. SPDX header on new files.
- No new dependencies; never edit the vendored `meterless/hmem/src`; never print or commit keys or tokens.
- Tests of new work on a test port (8766 or 8767), never by restarting the judged bot for a test.

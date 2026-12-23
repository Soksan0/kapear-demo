# Kapear AI

Kapear is a prototype Telegram assistant that helps people in Cambodia check suspicious messages and links, in Khmer or English. It explains what it noticed and what to do next, instead of giving a bare score.

**Live demo (runs in your browser, fictional examples): <https://soksan0.github.io/kapear-demo/>**

![Kapear's demo page showing a scam message being checked in a Telegram-style chat](docs/demo.png)

## Why

Phishing and scam messages spread through Telegram, and most checking tools are English-only. Kapear tries to give a calm, plain-language second opinion before someone taps.

## How it checks

1. **Scam signals.** Rules for pressure, impersonation and requests for codes or fees, in Khmer and English.
2. **Known links.** Exact-URL matches against a dated PhishTank snapshot (42,965 unique indicators, imported 21 Nov 2026). Submitted links are never opened.
3. **Optional extras.** Gemini (given redacted text) and Google Safe Browsing (hash prefixes only), when keys are set.

Each answer states its uncertainty. A new scam missing from the snapshot is reported as "not found", never as "safe".

## What I decided

- Check only what a person chooses to send, and store only daily totals.
- Say when a check was incomplete, and let confirmed positives win over everything else.
- Test with synthetic messages only. Those results measure the rules' logic, not accuracy on real scams.

## How I used AI agents

Built with AI coding agents under my direction. The code has 38 automated tests, which pass on Node 24.

## What is in this repo

| Path | What it is |
|---|---|
| `/` (index.html, app.mjs, analysis.mjs ...) | The built demo served on GitHub Pages |
| [`bot/`](bot/) | Source: Telegram bot, PhishTank importer, checks, tests, and the demo's source (`bot/web`). See [`bot/README.md`](bot/README.md) to run it. |

## Known limits

- Prototype. The bot needs a machine that stays on and online, and was built to run on a Mac.
- Exact-URL matching only. No fuzzy or look-alike domain detection yet.
- Khmer and mixed-language test messages still need independent review.
- Screenshot reading (OCR) is switched off because it fails its own quality gate. QR checks work.

# Kapear

**[Try the demo in your browser](https://soksan0.github.io/kapear-demo/)** (uses made-up example messages)

Scam messages spread fast on Telegram in Cambodia: fake bank alerts, "you've won a prize" links, people pretending to be officials and asking for a code or a fee. Most link-checking tools are English-only and just give a score. Kapear is a prototype Telegram assistant that gives a calm second opinion, in Khmer or English, before someone taps.

![Kapear's demo page showing a scam message being checked in a Telegram-style chat](docs/demo.png)

## What it does

You forward a message or link you're unsure about. Kapear replies in plain words: what looks suspicious, how sure it is, and what to do next.

It looks at three things:

1. **Warning signs in the wording.** Pressure ("act now"), pretending to be a bank or ministry, asking for codes, passwords or fees. Works in Khmer and English.
2. **Known scam links.** It compares links against a list of reported phishing sites (a PhishTank snapshot of 42,965 links, imported 21 Nov 2026). It never opens the link itself.
3. **Optional extra checks.** Google Safe Browsing and Gemini can be switched on with API keys.

If a link isn't on the list, Kapear says "not found", never "safe", because a brand-new scam won't be listed yet.

## Choices I made

- Only check what a person chooses to send. Store daily totals, not messages.
- Always say when a check was incomplete.
- Test with made-up messages only. Those tests show the rules work as written. They don't prove how well it catches real scams.

## Limits

- It's a prototype. The bot runs on a Mac that has to stay on and online.
- Links must match the list exactly. Look-alike domains aren't caught yet.
- The Khmer test messages still need a native speaker's review.
- Reading screenshots is switched off because it isn't accurate enough yet. QR codes work.

## Background

I designed Kapear and set its rules and limits, and I used AI coding tools to help write the code. It has 38 automated tests, which pass on Node 24.

## What's in this repo

| Folder | What it is |
|---|---|
| `/` (index.html, app.mjs, ...) | The browser demo served on GitHub Pages |
| [`bot/`](bot/) | The Telegram bot, the scam-list importer, the checks and the tests. [`bot/README.md`](bot/README.md) explains how to run it. |

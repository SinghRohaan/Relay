# Relay

**Your friends trained. Your turn.**

Relay is a social fitness app with a voice. It calls you in the app, in your language, and asks if you're training today. Then it calls your friends, passes on the times they can make, and settles on one that works. A pixel version of you lives on your desktop and passes the news on.

I'm building it for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), in the Hit the Gym track, and publishing it here one working piece at a time.

![Typing "saade saat baje" on the Relay page. The pixel person asks "7:30. Is that right?"](docs/say-a-time.png)

## What's here today

**Relay's voice.** One file talks to three Sarvam models:

| What happens | Sarvam model |
|---|---|
| Relay hears what you said, even when you switch languages halfway | Saaras (`saaras:v4`) |
| Relay works out what you meant: yes, no, another time, alone, or something urgent like chest pain | `sarvam-105b` |
| Relay answers out loud in your language | Bulbul (`bulbul:v4-flash`) |

**Times the way people say them.** "saade saat", "ஏழரை", "quarter past seven" and "7 nahi, 7:30" all become a real time. This is plain code with no model involved, so it's instant and free.

**The pixel person.** Drawn cell by cell in code, with no image files. It walks, flexes, dances, naps and follows your cursor.

Languages: English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati and Punjabi.

## Try it

You need [Node](https://nodejs.org) 24 or newer.

```
npm install
npm run dev
```

Open http://localhost:5178, type a time in any of the ten languages, and click the pixel person. This page doesn't need a key.

To hear from Sarvam itself, get a key from the [Sarvam dashboard](https://indus.sarvam.ai/key-management) and add it:

- **Windows:** run `npm run key`. A small window hides the key as you paste it.
- **Mac and Linux:** copy `.env.example` to `.env` and put the key after `SARVAM_API_KEY=`.

Then run `npm run check-voice`. Relay speaks a line, listens to its own voice, and works out what it meant. My run on 25 December:

```
1. Speaking works. 1.0 s for 4.2 seconds of sound.
2. Listening works. 0.3 s. It heard: "7:30 works for me. I am stuck till then."
3. Understanding works. 0.5 s. It took that as: time, 7:30.

This cost roughly 0.12 rupees. Voice is ready.
```

## The model listens. The code decides.

`sarvam-105b` only labels what you said, as one of seven fixed answers. It never picks the time or talks to your friends on its own. Relay checks every answer it gives, and says a time back to you before anything is agreed.

## What's coming

- [x] **25 Dec:** Relay's voice, spoken times and the pixel person
- [ ] **26 Dec:** sign up with your goal and BMI, and turn your photo into your own pixel person
- [ ] **27 Dec:** log workouts, see which friends trained, and get nudged
- [ ] **28 Dec:** the calls, where Relay rings your friends and settles on a time
- [ ] **29 Dec:** the desktop person, a live link and a demo video

## Where things are

| | |
|---|---|
| `server/sarvam.ts` | The three Sarvam calls, with time limits, one retry and checks on every answer |
| `server/times.ts` | Spoken times in ten languages |
| `shared/pixel.ts` | The pixel person |
| `web/` | The page you can try |
| `tests/` | Run them with `npm run check`. They use a stand-in for Sarvam, so they cost nothing |

## Privacy

Your key stays in `.env`, which is never committed. Relay doesn't log what you say, the sound of it, or the key.

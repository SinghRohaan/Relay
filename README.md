# Relay

**Your friends trained. Your turn.**

Relay is a social fitness app with a voice. It calls you in the app, in your language, and asks if you're training today. Then it calls your friends, passes on the times they can make, and settles on one that works.

I'm building it for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), in the Hit the Gym track, and publishing it here one working piece at a time.

![A frame from a real call: Arjun left a message in Hindi, Rohaan hears it in English, and the panel between them shows what each Sarvam model did](docs/calls.png)

**[Watch a real call, 86 seconds](https://cdn.jsdelivr.net/gh/SinghRohaan/Relay@main/docs/demo.mp4).** It is this app with the real Sarvam models, in one take and not sped up. The two callers are Bulbul voices.

## What works today

1. **Sign up.** Pick a goal, get your BMI with the ranges used for Asian adults, and turn a photo into a small pixel version of you. The photo never leaves your browser.
2. **Add a friend** with a link.
3. **Press Call me.** Relay talks with you, then rings your friends while they have Relay open. If someone needs another time, Relay rings you back and asks. No phone number is involved.

Rohaan speaks English and Arjun speaks Hindi, and neither has to switch. Arjun says "ऑफिस में फँसा हूँ, साढ़े सात तक पहुँच जाऊँगा". Rohaan hears "I am stuck in the office, I will reach by 7:30" and can read Arjun's own words under it, because a translation can miss something.

## Five Sarvam models in one call

| What happens | Sarvam model |
|---|---|
| Relay hears what you said, even when you switch languages halfway | Saaras (`saaras:v4`) |
| Relay works out what you meant: yes, no, another time, alone, or something urgent like chest pain | `sarvam-105b` |
| Relay checks if a yes is a real yes. "Haan haan, dekhte hain" has a yes in it and still means maybe | Prism (`sarvam-prism`) |
| Relay passes your message to a friend who speaks another language | Mayura (`mayura:v1`) |
| Relay answers out loud in your language | Bulbul (`bulbul:v4-flash`) |

The 105B and Prism read your reply at the same time, so the second opinion adds no waiting.

Languages: English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati and Punjabi.

## Try it

You need [Node](https://nodejs.org) 24 or newer.

```
npm install
npm run dev
```

Open http://localhost:5178 and make an account. To try a call on your own, open a second browser or a private window, make another account there, and send yourself the friend link. Without a key, calls work by tapping and typing.

To give Relay its voice, get a key from the [Sarvam dashboard](https://indus.sarvam.ai/key-management) and add it:

- **Windows:** run `npm run key`. A small window hides the key as you paste it.
- **Mac and Linux:** copy `.env.example` to `.env` and put the key after `SARVAM_API_KEY=`.

Then run `npm run check-voice` to try all five models once. My run on 26 December:

```
Checking Relay's voice with Sarvam.
1. Speaking works. 0.7 s for 3.3 seconds of sound.
2. Listening works. 0.4 s. It heard: "7:30 works for me. I am stuck till then."
3. Understanding works. 0.3 s. It took that as: time, 7:30.
4. Being sure works. 0.1 s. "haan haan, dekhte hain" is 95% likely to be a dodge, "haan, aa raha hoon" 3%.
5. Translating works. 0.7 s. "ऑफिस में फँसा हूँ, साढ़े सात तक पहुँच जाऊँगा" became "I am stuck in the office, I will reach by 7:30"
This cost roughly 0.21 rupees. Voice is ready.
```

## The model listens. The code decides.

`sarvam-105b` only labels what you said, as one of seven fixed answers. It never picks the time or talks to your friends on its own. Relay checks every answer it gives, and says a time back to you before anything is agreed.

Times like "saade saat", "ஏழரை" and "7 nahi, 7:30" are read by plain code with no model involved.

When Prism thinks a yes is a dodge, Relay asks once more. If the second answer is just as vague, it waits for a tap instead of booking you. I compared several ways of asking Prism on 52 sample replies in all ten languages. The one Relay uses got 51 right. It missed the sarcasm in "sure, like that will happen".

## What's coming

- [x] **25 Dec:** Relay's voice, spoken times and the pixel person
- [x] **26 Dec:** sign up, friends, and the calls
- [ ] **27 Dec:** a live link, workouts you can log by voice or from a photo of your gym plan, and nudges when a friend trained
- [ ] **28 Dec:** your pixel person on your desktop
- [ ] **29 Dec:** polish and the full demo

## Where things are

| | |
|---|---|
| `server/sarvam.ts` | Every Sarvam call, with time limits, one retry and checks on each answer |
| `server/calls.ts` | What Relay says next in a call |
| `server/meets.ts` | A plan between friends: who was asked, who can make it, who rings when |
| `server/lines.ts` | Relay's lines in ten languages |
| `server/times.ts` | Spoken times in ten languages |
| `shared/pixel.ts` | The pixel person |
| `web/` | The app |
| `tests/` | Run them with `npm run check`. They use a stand-in for Sarvam, so they cost nothing |

## Privacy

- Your key stays in `.env`, which is never committed.
- Your weight, BMI, goal and pain are shown only to you.
- What you say goes to Sarvam to be understood. Relay doesn't keep the sound, and what you said on a call is erased when the call ends.
- If you leave a message for a friend, it's saved with that day's plan and only the friend who asked you sees it.
- Everything else is in one database file in `data/` on the computer that runs Relay. Deleting your account removes your part of it.
- Relay is an AI, and it tells the friends it calls. If you say you have chest pain, it stops and tells you to call 112.

# Relay

**Your friends trained. Your turn.**

Relay is a social fitness app with a voice. It calls you in the app, in your language, and asks if you're training today. Then it calls your friends, passes on the times they can make, and settles on one that works. At the gym you say your sets instead of typing them, and when you finish, your friends hear that it's their turn.

**[Open Relay: relay-gym.vercel.app](https://relay-gym.vercel.app)** and press **Try the demo**. No account needed. Relay calls you in seconds.

I'm building it for the [Sarvam Year-End Hackathon](https://www.sarvam.ai/year-end-hackathon), in the Hit the Gym track, and publishing it here one working piece at a time.

[![Relay, the two-minute film: a pixel friend who said yes to the gym says "haan haan, dekhte hain", yeah yeah, we will see](docs/launch.jpg)](https://cdn.jsdelivr.net/gh/SinghRohaan/Relay@main/docs/relay-film.mp4)

**[Watch the film, two minutes with sound](https://cdn.jsdelivr.net/gh/SinghRohaan/Relay@main/docs/relay-film.mp4).** The calls, the paper plan and the spoken sets are recordings of this app with the real Sarvam models, with the waiting time cut out and Rohaan's three replies re-voiced. The opening, the desktop scene and the ending are drawn with the app's own pixel people. Every voice is Bulbul.

![A frame from a real call: Arjun left a message in Hindi, Rohaan hears it in English, and the panel between them shows what each Sarvam model did](docs/calls.png)

**[Watch a real call, 86 seconds](https://cdn.jsdelivr.net/gh/SinghRohaan/Relay@main/docs/demo.mp4).** It is this app with the real Sarvam models, in one take and not sped up. The two callers are Bulbul voices.

## Try it alone in two minutes

Relay is about friends, so the demo comes with two.

1. Open [relay-gym.vercel.app](https://relay-gym.vercel.app) and press **Try the demo**. Allow the microphone if you want to talk. Tapping works too.
2. Relay rings. Say you're going, pick a time, and ask your friends.
3. Arjun's app rings. First he says "haan haan, dekhte hain". Prism scores that live, you see how likely it is to be a dodge, and Relay asks again. This time he's stuck at work, and says so in Hindi.
4. Relay calls you back with what he said, in English, and the time he can make. Say yes and it's a deal.
5. Open a workout and say a set: "bench press saath kilo, aath, aath, saat".

Arjun and Meera are made up and their replies are written in advance, in [`server/demo.ts`](server/demo.ts). What you say goes through the same Sarvam models as any other call, and Arjun's Hindi is translated by Mayura while you wait. Leaving the demo deletes it.

Between 7 am and 9:30 pm Relay rings by itself. At other hours, press **Call me**.

## What works today

1. **Get your first workout.** Pick a goal, see your BMI with the ranges used for Asian adults, say what hurts, and turn a photo into a small pixel version of you. The photo never leaves your browser. Make an account only once you want to keep it all.
2. **Add a friend** with a link.
3. **Get a plan.** Relay builds one from your goal, your equipment and your past workouts, and leaves out what presses on a sore spot. Or photograph the plan your trainer wrote and train from that.
4. **Say your sets.** "Bench press saath kilo, aath, aath, aakhri mein saat" becomes 60 kg × 8, 8, 7. You see it first and tap to log it.
5. **Post it.** Friends who haven't trained yet get told it's their turn. They can say yes, say no, like it or answer back.
6. **Press Call me.** Relay talks with you, then rings your friends while they have Relay open. If someone needs another time, Relay rings you back and asks. No phone number is involved.
7. **Put yourself on your desktop.** Your pixel person stands on your Windows screen, tells you when a friend trained, and rings when one wants company.

![Saying sets in Hindi and English, a photo of a handwritten plan becoming a workout, and what a friend sees afterwards](docs/workouts.png)

Rohaan speaks English and Arjun speaks Hindi, and neither has to switch. Arjun says "ऑफिस में फँसा हूँ, साढ़े सात तक पहुँच जाऊँगा". Rohaan hears "I am stuck in the office, I will reach by 7:30" and can read Arjun's own words under it, because a translation can miss something.

## On your desktop

![Three moments from the real desktop person: a friend trained, a friend is asking, and a remark about your mouse](docs/desktop.png)

A pixel version of you lives on your screen. It walks around, blinks, looks at your cursor, and says things like "Your mouse has had a longer workout than you." You choose how much it talks, and whether it's straight, friendly or savage.

It also does a job. A friend finishes a workout and it waves: "Arjun just trained. It's your turn." A friend wants company and it rings. If you've sat for 50 minutes, it suggests standing up.

Drag it somewhere and it stays there. Right-click it for a menu, where you can hide it for two hours.

To run it you need Windows and [Node](https://nodejs.org) 24 or newer:

```
git clone https://github.com/SinghRohaan/Relay
cd Relay
npm install
npm run desktop
```

It shows a short code and opens the live app in your browser. If the browser shows the same code, say yes. To use a Relay on your own computer instead, set `RELAY_URL` to `http://localhost:5178` first.

It hides its cards while something is full screen, so a call can go unanswered then.

## Eight Sarvam products, one job each

On a call:

| What happens | Sarvam product |
|---|---|
| Relay hears what you said, even when you switch languages halfway | Saaras (`saaras:v4`) |
| Relay works out what you meant: yes, no, another time, alone, or something urgent like chest pain | `sarvam-105b` |
| Relay checks if a yes is a real yes. "Haan haan, dekhte hain" has a yes in it and still means maybe | Prism (`sarvam-prism`) |
| Relay passes your message to a friend who speaks another language | Mayura (`mayura:v1`) |
| Relay answers out loud in your language | Bulbul (`bulbul:v4-flash`) |
| If the 105B is busy or slow, an open model takes over so the call doesn't stall | Token Factory (`gemma4`) |

At the gym:

| What happens | Sarvam product |
|---|---|
| Your spoken sets become rows with an exercise, a weight and reps | Dictate |
| A photo of a written plan becomes a workout | Document AI |

The 105B and Prism read your reply at the same time, so the second opinion adds no waiting.

Languages on calls: English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati and Punjabi. I've tried spoken sets in English, Hindi and a mix of the two.

## A number you didn't say never gets logged

Dictate hears you and writes the sets down in one go. Relay then looks for every weight and every rep in the words it heard. If one isn't there, nothing is logged and Relay asks you to say it again.

Plain code handles the rest, with no model involved: it matches "bench" to the bench press in your workout, turns pounds into kilos, and works out what "same weight, eight reps" refers to. If it doesn't know a lift, it says so and you pick one.

A photographed plan works the same way. Anything the plan doesn't say stays blank, and lines that were hard to read are marked. Document AI sometimes skips a line without numbers, such as "push-ups till failure", so check the list before you start.

## Try it

You need [Node](https://nodejs.org) 24 or newer.

```
npm install
npm run dev
```

Open http://localhost:5178 and press **Try the demo**, or answer the questions and make an account. To try a call between two real accounts, open a second browser or a private window, make another account there, and send yourself the friend link. Without a key, calls work by tapping and typing.

To give Relay its voice, get a key from the [Sarvam dashboard](https://indus.sarvam.ai/key-management) and add it:

- **Windows:** run `npm run key`. A small window hides the key as you paste it.
- **Mac and Linux:** copy `.env.example` to `.env` and put the key after `SARVAM_API_KEY=`.

Then run `npm run check-voice` to try all eight products once. My run on 27 December:

```
Checking Relay's voice with Sarvam.
1. Speaking works. 1.0 s for 3.8 seconds of sound.
2. Listening works. 0.4 s. It heard: "7:30 works for me. I am stuck till then."
3. Understanding works. 0.2 s. It took that as: time, 7:30.
4. Being sure works. 0.2 s. "haan haan, dekhte hain" is 95% likely to be a dodge, "haan, aa raha hoon" 3%.
5. Translating works. 0.7 s. "ऑफिस में फँसा हूँ, साढ़े सात तक पहुँच जाऊँगा" became "I am stuck in the office, I will reach by 7:30"
6. Writing down sets works. 1.0 s. "Bench press 60 kilos, 8, 8 and 7." became 60 kg x 8, 60 kg x 8, 60 kg x 7.
7. Reading a plan works. 3.4 s. "Push day" has Barbell Bench Press, Incline DB press, Dumbbell Shoulder Press, Side Lateral Raise, Triceps Pushdown.
8. The backup model works. 0.3 s. It took "haan, aa raha hoon" as: yes.

This cost roughly 1.36 rupees. Voice is ready.
```

The plan in `web/public/sample-plan.jpg` is one I made up for testing.

## Put it online

The live app runs on [Vercel](https://vercel.com) with a [Turso](https://turso.tech) database, both on free plans in Mumbai. Accounts stay when a new version goes up. For your own copy:

1. Make a Vercel project from this repository. `vercel.json` has the build settings.
2. Add Turso from Vercel's marketplace and connect it to the project. It sets `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
3. Add your `SARVAM_API_KEY` in the project's environment variables, then deploy.

Without the Turso variables Relay uses a database file on the computer it runs on, which Vercel doesn't keep.

Render works too:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/SinghRohaan/Relay)

This puts your own copy on Render's free plan and asks for your Sarvam key on the way. The free plan sleeps after 15 quiet minutes, takes about a minute to wake up, and forgets its accounts when it sleeps.

On either one, Relay limits how much one person, one address and everyone together can use. On Render's free plan the shared count starts over after a sleep. Use a key whose credits you can afford to lose.

## The model listens. The code decides.

`sarvam-105b` only labels what you said, as one of seven fixed answers. It never picks the time or talks to your friends on its own. Relay checks every answer it gives, and says a time back to you before anything is agreed.

Times like "saade saat", "ஏழரை" and "7 nahi, 7:30" are read by plain code with no model involved.

When Prism thinks a yes is a dodge, Relay asks once more. If the second answer is just as vague, it waits for a tap instead of booking you. I compared several ways of asking Prism on 52 sample replies in all ten languages. The one Relay uses got 51 right. It missed the sarcasm in "sure, like that will happen".

## What's coming

- [x] **25 Dec:** Relay's voice, spoken times and the pixel person
- [x] **26 Dec:** sign up, friends, and the calls
- [x] **27 Dec:** workouts you can log by voice or from a photo of your gym plan, a feed, and nudges when a friend trained
- [x] **28 Dec:** your pixel person on your desktop, and your first workout before you sign up
- [x] **29 Dec:** a demo you can try alone, with two made-up friends

## Where things are

| | |
|---|---|
| `server/sarvam.ts` | Every Sarvam call, with time limits, one retry and checks on each answer |
| `shared/sets.ts` | From spoken or written words to sets, and the check that refuses numbers nobody said |
| `server/log.ts` | Recordings and plan photos on their way to Sarvam, with daily limits |
| `server/social.ts` | Workouts, likes, comments, and who gets told to train |
| `server/calls.ts` | What Relay says next in a call |
| `server/meets.ts` | A plan between friends: who was asked, who can make it, who rings when |
| `server/demo.ts` | The one-tap demo and its two made-up friends |
| `server/lines.ts` | Relay's lines in ten languages |
| `server/times.ts` | Spoken times in ten languages |
| `server/db.ts`, `server/remote.ts` | The database: a file on your computer, or Turso online |
| `tools/vercel.mjs` | Packs the app for Vercel |
| `desktop/` | The person on your desktop. `talk.cjs` has what it says, `reminders.cjs` when it reminds you |
| `server/devices.ts` | Connecting a laptop with a code, and what it gets to see |
| `shared/pixel.ts` | The pixel person |
| `web/` | The app |
| `tests/` | Run them with `npm run check`. They use a stand-in for Sarvam, so they cost nothing |

## Privacy

- Your key stays in `.env`, which is never committed.
- Your weight, BMI, goal and pain are shown only to you.
- What you say and any plan you photograph go to Sarvam to be understood. Relay doesn't keep the sound or the photo, and what you said on a call is erased when the call ends.
- Workouts you post are for your friends. Save one privately and only you see it.
- If you leave a message for a friend, it's saved with that day's plan and only the friend who asked you sees it.
- A connected laptop gets your name, pixel person, settings, plan for today and whether you trained or said not today. It also gets your friends' names, whether they trained, and their nudges and invitations. It never gets your weight, BMI or what hurts. Its key is stored encrypted on the laptop, and you can remove a laptop in the You tab.
- A demo is deleted when you leave it. If you just close the page, it goes the next time someone starts a demo after a day has passed.
- What you answer before making an account stays in that browser tab until you make one.
- Everything else is in one database: a file in `data/` on the computer that runs Relay, or Turso for the live app. Deleting your account removes your part of it.
- Relay is an AI, and it tells the friends it calls. If you say you have chest pain, it stops and tells you to call 112.

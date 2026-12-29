// The one agreed shape between server, web app and desktop widget.
export type Goal = 'gain' | 'lose' | 'maintain' | 'stronger'
export type Lang = 'en-IN' | 'hi-IN' | 'ta-IN' | 'te-IN' | 'kn-IN' | 'ml-IN' | 'mr-IN' | 'bn-IN' | 'gu-IN' | 'pa-IN'
export type Muscle = 'Chest' | 'Back' | 'Legs' | 'Shoulders' | 'Arms' | 'Core'
/** Private to the user. Friends never receive any of this. */
export type Profile = {
  goal: Goal; age: number; sex: 'female' | 'male' | 'other' | null; heightCm: number; weightKg: number; targetKg: number | null
  experience: 'new' | 'some' | 'regular'; kit: 'gym' | 'dumbbells' | 'none'; hurts: string[]
  days: number[] /** Monday = 0 */; time: string /** 'HH:MM', 24 hour */; lang: Lang; units: 'metric' | 'imperial'
}
export type Settings = { push: 'once' | 'keep' | 'call'; tone: 'straight' | 'friendly' | 'savage'; mayCall: boolean; tellFriends: boolean; chatty: 'quiet' | 'some' | 'lots' }
export const SETTINGS: Settings = { push: 'keep', tone: 'friendly', mayCall: true, tellFriends: true, chatty: 'some' }
/** The pixel person. `head` is a tiny PNG at its native pixel size as a data URL. The photo itself never leaves the browser. */
export type Look = { v: 1; head: string | null; skin: string; hair: string; shirt: string; shorts: string }

export type SetRow = { kg: number; reps: number }
export type Lift = { name: string; sets: SetRow[] }
export type Workout = { id: string; user: string; who: string; day: string; at: number; title: string; note?: string; mins: number; lifts: Lift[]; shared: boolean; likes: string[]; comments: { who: string; text: string }[]; with: string[] }
export type Friend = { id: string; name: string; look: Look | null; week: number[]; trainedToday: boolean; lastDay: string | null; nudged: boolean }
export type Nudge = { id: string; from: string; fromId: string; text: string; at: number }

/** asking: not reached yet. ringing: their app is ringing. talking: on the call. */
export type Answer = 'asking' | 'ringing' | 'talking' | 'yes' | 'counter' | 'out' | 'noanswer'
/** `note` is a message they left for the host, in the host's language, with their own words in `said` when it was translated. Only the host gets it. */
export type Person = { id: string; name: string; answer: Answer; time: string | null; note?: { text: string; said: string | null }; dodge?: Dodge }
/** Demo only: a half-hearted yes from a made-up friend, and how likely Sarvam Prism found it to be a dodge, in percent. */
export type Dodge = { said: string; score: number }
/** One attempt to train together today. Server rules decide its fate; the language model never does. */
export type Meet = { id: string; host: string; hostName: string; title: string; day: string; time: string; status: 'open' | 'deal' | 'alone' | 'off'; people: Person[]; short?: boolean; at: number; closed?: boolean /** Too late to join, or the host chose to go alone. */; ask?: string | null /** The time a friend suggested, while the host decides. */ }
/** in: going today. no: said not today, being offered 30 minutes. out: really not today, so Relay stays quiet until tomorrow. */
export type Today = { said: 'in' | 'no' | 'out' | null; short: boolean }
/** Something is ringing for you right now. */
export type Ring = { kind: 'checkin' | 'invite' | 'counter'; meet: string | null; from: string; line: string; at: number }

export type State = {
  me: { id: string; username: string; name: string; profile: Profile | null; look: Look | null; settings: Settings }
  day: string; now: number; today: Today; friends: Friend[]; feed: Workout[]; mine: Workout[]; nudges: Nudge[]
  demo: boolean /** A guest trying Relay with two made-up friends. */; tz: string | null /** Set when a late demo runs on an early evening clock. */
  meet: Meet | null; ring: Ring | null; voice: boolean; devices: { id: string; label: string; seen: number }[]
}
/** What the desktop widget gets. No body numbers. */
export type DeviceState = { name: string; look: Look | null; settings: Settings; trainedToday: boolean; resting: boolean /** Said "not today" for good. */; friends: { name: string; trainedToday: boolean }[]; nudge: Nudge | null; ring: Ring | null; plan: { title: string; time: string; with: string[] } | null; day: string }

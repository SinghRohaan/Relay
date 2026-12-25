/** The languages Relay listens to and answers in. */
export type Lang = 'en-IN' | 'hi-IN' | 'ta-IN' | 'te-IN' | 'kn-IN' | 'ml-IN' | 'mr-IN' | 'bn-IN' | 'gu-IN' | 'pa-IN'
/** The pixel person. `head` is a tiny PNG at its native pixel size as a data URL. */
export type Look = { v: 1; head: string | null; skin: string; hair: string; shirt: string; shorts: string }

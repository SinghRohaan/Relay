// The exercises Relay may recommend (gym/P2_R3.md, section 2, plus a few for dumbbells or no kit). Anything else can still be logged.
import type { Muscle } from './api.ts'
export type { Muscle }
export type Equipment = 'Barbell' | 'Dumbbell' | 'Machine' | 'Cable' | 'Bodyweight'
/** Spelled the way the profile spells what hurts. */
export type Joint = 'Shoulder' | 'Neck' | 'Lower back' | 'Elbow' | 'Wrist' | 'Hip' | 'Knee' | 'Ankle'
export type Exercise = {
  id: string; name: string; muscle: Muscle; equipment: Equipment
  lo: number; hi: number; step: number; mult: 1 | 2
  /** The movement, so a plan doesn't do the same thing twice. */ move: string
  /** Joints this puts real load on. When one hurts, Relay leaves the exercise out. Wide on purpose. */ loads: Joint[]
}

const JOINTS: Record<string, Joint> = { s: 'Shoulder', n: 'Neck', b: 'Lower back', e: 'Elbow', w: 'Wrist', h: 'Hip', k: 'Knee', a: 'Ankle' }
const row = (id: string, name: string, muscle: Muscle, equipment: Equipment, lo: number, hi: number, step: number, move: string, loads: string, mult: 1 | 2 = 1): Exercise =>
  ({ id, name, muscle, equipment, lo, hi, step, mult, move, loads: [...loads].map(x => JOINTS[x]) })

// In each group, the biggest lifts come first.
export const EXERCISES: Exercise[] = [
  row('Barbell_Bench_Press_-_Medium_Grip', 'Barbell Bench Press', 'Chest', 'Barbell', 6, 10, 2.5, 'press', 'sew'),
  row('Dumbbell_Bench_Press', 'Dumbbell Bench Press', 'Chest', 'Dumbbell', 8, 12, 2.5, 'press', 'sew', 2),
  row('Machine_Bench_Press', 'Chest Press (Machine)', 'Chest', 'Machine', 8, 12, 5, 'press', 'sew'),
  row('Smith_Machine_Incline_Bench_Press', 'Incline Bench Press (Smith)', 'Chest', 'Machine', 8, 12, 2.5, 'incline', 'sew'),
  row('Cable_Crossover', 'Cable Fly', 'Chest', 'Cable', 10, 15, 2.5, 'fly', 's'),
  row('Dumbbell_Flyes', 'Dumbbell Fly', 'Chest', 'Dumbbell', 10, 15, 2.5, 'fly', 'se', 2),
  row('Pushups', 'Push-up', 'Chest', 'Bodyweight', 8, 20, 0, 'press', 'sew'),
  row('Push-Up_Wide', 'Wide Push-up', 'Chest', 'Bodyweight', 8, 20, 0, 'wide', 'sew'),
  row('Wide-Grip_Lat_Pulldown', 'Lat Pulldown (Cable)', 'Back', 'Cable', 8, 12, 5, 'pulldown', 'se'),
  row('Close-Grip_Front_Lat_Pulldown', 'Lat Pulldown Close Grip', 'Back', 'Cable', 8, 12, 5, 'pulldown', 'se'),
  row('Seated_Cable_Rows', 'Seated Cable Row', 'Back', 'Cable', 8, 12, 5, 'row', 'seb'),
  row('Seated_One-arm_Cable_Pulley_Rows', 'Single Arm Cable Row', 'Back', 'Cable', 8, 12, 2.5, 'row', 'seb', 2),
  row('One-Arm_Dumbbell_Row', 'Dumbbell Row', 'Back', 'Dumbbell', 8, 12, 2.5, 'row', 'seb', 2),
  row('Superman', 'Superman', 'Back', 'Bodyweight', 8, 15, 0, 'extend', 'nb'),
  row('Dumbbell_Shoulder_Press', 'Dumbbell Shoulder Press', 'Shoulders', 'Dumbbell', 6, 10, 2.5, 'overhead', 'snew', 2),
  row('Machine_Shoulder_Military_Press', 'Shoulder Press (Machine)', 'Shoulders', 'Machine', 8, 12, 5, 'overhead', 'snew'),
  row('Side_Lateral_Raise', 'Side Lateral Raise', 'Shoulders', 'Dumbbell', 10, 15, 2.5, 'raise', 'sn', 2),
  row('Reverse_Machine_Flyes', 'Reverse Fly (Machine)', 'Shoulders', 'Machine', 12, 15, 5, 'rear', 's'),
  row('Face_Pull', 'Face Pull', 'Shoulders', 'Cable', 12, 15, 2.5, 'rear', 'sne'),
  row('Pike_Push-up', 'Pike Push-up', 'Shoulders', 'Bodyweight', 5, 12, 0, 'overhead', 'snew'),
  row('Barbell_Squat', 'Barbell Squat', 'Legs', 'Barbell', 6, 10, 2.5, 'squat', 'sbhka'),
  row('Leg_Press', 'Leg Press', 'Legs', 'Machine', 8, 12, 5, 'squat', 'bhka'),
  row('Goblet_Squat', 'Goblet Squat', 'Legs', 'Dumbbell', 8, 12, 2.5, 'squat', 'bhkaew'),
  row('Romanian_Deadlift', 'Romanian Deadlift', 'Legs', 'Barbell', 8, 12, 2.5, 'hinge', 'bhw'),
  row('Stiff-Legged_Dumbbell_Deadlift', 'Dumbbell Romanian Deadlift', 'Legs', 'Dumbbell', 8, 12, 2.5, 'hinge', 'bhw', 2),
  row('Lying_Leg_Curls', 'Lying Leg Curl', 'Legs', 'Machine', 10, 15, 5, 'curl', 'k'),
  row('Leg_Extensions', 'Leg Extension', 'Legs', 'Machine', 10, 15, 5, 'extension', 'k'),
  row('Standing_Calf_Raises', 'Calf Raise', 'Legs', 'Machine', 12, 15, 5, 'calf', 'ab'),
  row('Bodyweight_Squat', 'Bodyweight Squat', 'Legs', 'Bodyweight', 10, 20, 0, 'squat', 'hka'),
  row('Butt_Lift_Bridge', 'Glute Bridge', 'Legs', 'Bodyweight', 10, 20, 0, 'hinge', 'bh'),
  row('Barbell_Curl', 'Barbell Curl', 'Arms', 'Barbell', 10, 15, 2.5, 'curl', 'ew'),
  row('Dumbbell_Bicep_Curl', 'Dumbbell Curl', 'Arms', 'Dumbbell', 10, 15, 2.5, 'curl', 'ew', 2),
  row('Triceps_Pushdown', 'Triceps Pushdown', 'Arms', 'Cable', 10, 15, 2.5, 'triceps', 'ew'),
  row('Push-Ups_-_Close_Triceps_Position', 'Close-grip Push-up', 'Arms', 'Bodyweight', 6, 15, 0, 'triceps', 'sew'),
  row('Cable_Crunch', 'Cable Crunch', 'Core', 'Cable', 12, 15, 2.5, 'crunch', 'nb'),
  row('Crunches', 'Crunch', 'Core', 'Bodyweight', 10, 20, 0, 'crunch', 'nb'),
  row('Dead_Bug', 'Dead Bug', 'Core', 'Bodyweight', 8, 15, 0, 'brace', 'h'),
]
export const byName = (n: string) => EXERCISES.find(e => e.name === n)

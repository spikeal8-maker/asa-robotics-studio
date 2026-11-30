/** The original N20 hub already has five through holes at a 9 mm radius
 * (assets/round-v9/generate.py). Read that wheel, without inventing a second
 * 20-slot disk. TT keeps the separate teaching encoder disk. */
export const ENCODER_PATTERN_V20 = Object.freeze({
  tt: Object.freeze({pulsesPerRevolution:20,kind:'slotted-disk'}),
  n20: Object.freeze({pulsesPerRevolution:5,kind:'wheel-apertures',radius:.009,holeRadius:.003}),
});

export function encoderPatternV20(robot={},side='left') {
  const slot=side==='right'?'wheelRight':'wheelLeft';
  return robot.parts?.[slot]==='wheel-n20-42'?ENCODER_PATTERN_V20.n20:ENCODER_PATTERN_V20.tt;
}

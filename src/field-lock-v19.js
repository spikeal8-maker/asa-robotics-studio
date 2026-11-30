/** The owner's lock protects a robot only during an active program run.
 * Pause/stop are editing states; existing explicit lock preferences survive. */
export function isRobotPoseLockedV19(state = {}) {
  return state.field?.robotEditLocked === true && state.sim?.running === true;
}

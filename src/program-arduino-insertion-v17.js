// Exact insertion/drop functions from owner ASA Lab c63d19de, type annotations removed.
const ARDUINO_EDITOR_PADDING_TOP=10;
function insertArduinoSnippet(source, snippet, position) {
  const at = Math.max(0, Math.min(source.length, Math.trunc(position)));
  const before = source.slice(0, at);
  const after = source.slice(at);
  const leadingBreak = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
  const trailingBreak = after.length > 0 && !after.startsWith("\n") ? "\n" : "";
  const insertion = `${leadingBreak}${snippet}${trailingBreak}`;
  return {
    source: `${before}${insertion}${after}`,
    cursor: before.length + insertion.length
  };
}
function arduinoSnippetDropTarget(source, pointerY, scrollTop, fontSize) {
  const lineHeight = Math.max(1, fontSize * 1.45);
  const lineCount = source.split("\n").length;
  const lineIndex = Math.max(
    0,
    Math.min(
      lineCount,
      Math.round((pointerY + scrollTop - ARDUINO_EDITOR_PADDING_TOP) / lineHeight)
    )
  );
  let position = source.length;
  if (lineIndex < lineCount) {
    position = 0;
    for (let index = 0; index < lineIndex; index += 1) {
      position = source.indexOf("\n", position) + 1;
    }
  }
  return {
    lineIndex,
    position,
    top: ARDUINO_EDITOR_PADDING_TOP + lineIndex * lineHeight - scrollTop
  };
}
export {
  arduinoSnippetDropTarget,
  insertArduinoSnippet
};

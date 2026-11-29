// ASA Lab c63d19de source-language, TS removed. Text reference only; no runtime support claim.
const KEYWORDS = /* @__PURE__ */ new Set([
  "break",
  "case",
  "continue",
  "default",
  "do",
  "else",
  "for",
  "goto",
  "if",
  "return",
  "sizeof",
  "switch",
  "while"
]);
const TYPES = /* @__PURE__ */ new Set([
  "bool",
  "boolean",
  "byte",
  "char",
  "const",
  "double",
  "float",
  "int",
  "long",
  "short",
  "signed",
  "String",
  "unsigned",
  "void",
  "word"
]);
const CONSTANTS = /* @__PURE__ */ new Set([
  "A0",
  "A1",
  "A2",
  "A3",
  "A4",
  "A5",
  "CHANGE",
  "DEC",
  "FALLING",
  "false",
  "HIGH",
  "HEX",
  "INPUT",
  "INPUT_PULLUP",
  "LED_BUILTIN",
  "LOW",
  "OCT",
  "OUTPUT",
  "PI",
  "RISING",
  "true"
]);
const BUILTINS = /* @__PURE__ */ new Set([
  "analogRead",
  "analogReference",
  "analogWrite",
  "attachInterrupt",
  "begin",
  "delay",
  "delayMicroseconds",
  "detachInterrupt",
  "digitalRead",
  "digitalWrite",
  "end",
  "loop",
  "map",
  "micros",
  "millis",
  "noInterrupts",
  "noTone",
  "pinMode",
  "print",
  "println",
  "pulseIn",
  "random",
  "randomSeed",
  "read",
  "Serial",
  "setTimeout",
  "setup",
  "shiftIn",
  "shiftOut",
  "tone",
  "write"
]);
const COMPLETION_DEFINITIONS = {
  "Servo.h": {
    label: "Servo.h",
    detail: "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0432\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u044B\u0439 \u0430\u0434\u0430\u043F\u0442\u0435\u0440 Servo",
    insertText: "#include <Servo.h>\nServo servo;",
    example: "#include <Servo.h> / Servo servo;",
    lineComplete: true
  },
  "Servo.attach": {
    label: "Servo.attach",
    detail: "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u043D\u044B\u0439 \u043E\u0431\u044A\u0435\u043A\u0442 servo \u043A \u0432\u044B\u0432\u043E\u0434\u0443",
    insertText: "servo.attach(9);",
    example: "servo.attach(9);",
    lineComplete: true
  },
  "Servo.write": {
    label: "Servo.write",
    detail: "\u0417\u0430\u0434\u0430\u0442\u044C \u0443\u0433\u043E\u043B \u043E\u0431\u044A\u0435\u043A\u0442\u0430 servo",
    insertText: "servo.write(90);",
    example: "servo.write(90);",
    lineComplete: true
  },
  "Servo.read": {
    label: "Servo.read",
    detail: "\u041F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u0437\u0430\u0434\u0430\u043D\u043D\u044B\u0439 \u0443\u0433\u043E\u043B \u043E\u0431\u044A\u0435\u043A\u0442\u0430 servo",
    insertText: "int angle = servo.read();",
    example: "servo.read()",
    lineComplete: true
  },
  "Servo.detach": {
    label: "Servo.detach",
    detail: "\u041E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043E\u0431\u044A\u0435\u043A\u0442 servo",
    insertText: "servo.detach();",
    example: "servo.detach();",
    lineComplete: true
  },
  readUltrasonicCm: {
    label: "readUltrasonicCm",
    detail: "\u0418\u0437\u043C\u0435\u0440\u0438\u0442\u044C \u0440\u0430\u0441\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u0447\u0435\u0440\u0435\u0437 trigger/echo",
    insertText: "int distance = readUltrasonicCm(7, 8);",
    example: "readUltrasonicCm(7, 8)",
    lineComplete: true
  },
  setup: {
    label: "setup",
    detail: "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430 \u043F\u0440\u0438 \u0437\u0430\u043F\u0443\u0441\u043A\u0435",
    insertText: "void setup() {\n  pinMode(13, OUTPUT);\n}",
    example: "void setup() { \u2026 }",
    lineComplete: true
  },
  loop: {
    label: "loop",
    detail: "\u041F\u043E\u0432\u0442\u043E\u0440\u044F\u044E\u0449\u0430\u044F\u0441\u044F \u043F\u0440\u043E\u0433\u0440\u0430\u043C\u043C\u0430",
    insertText: "void loop() {\n  digitalWrite(13, HIGH);\n}",
    example: "void loop() { \u2026 }",
    lineComplete: true
  },
  pinMode: {
    label: "pinMode",
    detail: "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0439 \u0432\u044B\u0432\u043E\u0434",
    insertText: "pinMode(13, OUTPUT);",
    example: "pinMode(13, OUTPUT);",
    lineComplete: true
  },
  digitalWrite: {
    label: "digitalWrite",
    detail: "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0439 \u0443\u0440\u043E\u0432\u0435\u043D\u044C",
    insertText: "digitalWrite(13, HIGH);",
    example: "digitalWrite(13, HIGH);",
    lineComplete: true
  },
  digitalRead: {
    label: "digitalRead",
    detail: "\u0421\u0447\u0438\u0442\u0430\u0442\u044C \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0439 \u0432\u0445\u043E\u0434",
    insertText: "int state = digitalRead(2);",
    example: "int state = digitalRead(2);",
    lineComplete: true
  },
  analogRead: {
    label: "analogRead",
    detail: "\u0421\u0447\u0438\u0442\u0430\u0442\u044C \u0430\u043D\u0430\u043B\u043E\u0433\u043E\u0432\u044B\u0439 \u0432\u0445\u043E\u0434",
    insertText: "int value = analogRead(A0);",
    example: "int value = analogRead(A0);",
    lineComplete: true
  },
  analogWrite: {
    label: "analogWrite",
    detail: "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0428\u0418\u041C-\u0443\u0440\u043E\u0432\u0435\u043D\u044C",
    insertText: "analogWrite(9, 128);",
    example: "analogWrite(9, 128);",
    lineComplete: true
  },
  delay: {
    label: "delay",
    detail: "\u041F\u0430\u0443\u0437\u0430 \u0432 \u043C\u0438\u043B\u043B\u0438\u0441\u0435\u043A\u0443\u043D\u0434\u0430\u0445",
    insertText: "delay(1000);",
    example: "delay(1000);",
    lineComplete: true
  },
  delayMicroseconds: {
    label: "delayMicroseconds",
    detail: "\u041F\u0430\u0443\u0437\u0430 \u0432 \u043C\u0438\u043A\u0440\u043E\u0441\u0435\u043A\u0443\u043D\u0434\u0430\u0445",
    insertText: "delayMicroseconds(50);",
    example: "delayMicroseconds(50);",
    lineComplete: true
  },
  tone: {
    label: "tone",
    detail: "\u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0437\u0432\u0443\u043A\u043E\u0432\u043E\u0439 \u0442\u043E\u043D",
    insertText: "tone(8, 440, 500);",
    example: "tone(8, 440, 500);",
    lineComplete: true
  },
  noTone: {
    label: "noTone",
    detail: "\u041E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u0437\u0432\u0443\u043A\u043E\u0432\u043E\u0439 \u0442\u043E\u043D",
    insertText: "noTone(8);",
    example: "noTone(8);",
    lineComplete: true
  },
  map: {
    label: "map",
    detail: "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0447\u0438\u0441\u043B\u043E \u0432 \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D",
    insertText: "int pwm = map(value, 0, 1023, 0, 255);",
    example: "map(value, 0, 1023, 0, 255)",
    lineComplete: true
  },
  constrain: {
    label: "constrain",
    detail: "\u041E\u0433\u0440\u0430\u043D\u0438\u0447\u0438\u0442\u044C \u0447\u0438\u0441\u043B\u043E \u0433\u0440\u0430\u043D\u0438\u0446\u0430\u043C\u0438",
    insertText: "value = constrain(value, 0, 255);",
    example: "constrain(value, 0, 255)",
    lineComplete: true
  },
  abs: {
    label: "abs",
    detail: "\u041F\u043E\u043B\u0443\u0447\u0438\u0442\u044C \u043C\u043E\u0434\u0443\u043B\u044C \u0447\u0438\u0441\u043B\u0430",
    insertText: "int magnitude = abs(value);",
    example: "abs(value)",
    lineComplete: true
  },
  min: {
    label: "min",
    detail: "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u043C\u0435\u043D\u044C\u0448\u0435\u0435 \u0447\u0438\u0441\u043B\u043E",
    insertText: "int lower = min(left, right);",
    example: "min(left, right)",
    lineComplete: true
  },
  max: {
    label: "max",
    detail: "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0431\u043E\u043B\u044C\u0448\u0435\u0435 \u0447\u0438\u0441\u043B\u043E",
    insertText: "int upper = max(left, right);",
    example: "max(left, right)",
    lineComplete: true
  },
  millis: {
    label: "millis",
    detail: "\u041F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u0432\u0440\u0435\u043C\u044F \u0441\u0438\u043C\u0443\u043B\u044F\u0446\u0438\u0438",
    insertText: "unsigned long now = millis();",
    example: "unsigned long now = millis();",
    lineComplete: true
  },
  micros: {
    label: "micros",
    detail: "\u041F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u043C\u0438\u043A\u0440\u043E\u0441\u0435\u043A\u0443\u043D\u0434\u043D\u043E\u0435 \u0432\u0440\u0435\u043C\u044F",
    insertText: "unsigned long now = micros();",
    example: "unsigned long now = micros();",
    lineComplete: true
  },
  pulseIn: {
    label: "pulseIn",
    detail: "\u0418\u0437\u043C\u0435\u0440\u0438\u0442\u044C \u0434\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C \u0438\u043C\u043F\u0443\u043B\u044C\u0441\u0430",
    insertText: "long width = pulseIn(7, HIGH);",
    example: "long width = pulseIn(7, HIGH);",
    lineComplete: true
  },
  random: {
    label: "random",
    detail: "\u041F\u043E\u043B\u0443\u0447\u0438\u0442\u044C \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u043E\u0435 \u0447\u0438\u0441\u043B\u043E",
    insertText: "long value = random(0, 100);",
    example: "random(0, 100)",
    lineComplete: true
  },
  randomSeed: {
    label: "randomSeed",
    detail: "\u0417\u0430\u0434\u0430\u0442\u044C \u043D\u0430\u0447\u0430\u043B\u044C\u043D\u043E\u0435 \u0441\u043B\u0443\u0447\u0430\u0439\u043D\u043E\u0435 \u0447\u0438\u0441\u043B\u043E",
    insertText: "randomSeed(42);",
    example: "randomSeed(42);",
    lineComplete: true
  },
  "Serial.begin": {
    label: "Serial.begin",
    detail: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u043D\u044B\u0439 \u043F\u043E\u0440\u0442",
    insertText: "Serial.begin(9600);",
    example: "Serial.begin(9600);",
    lineComplete: true
  },
  "Serial.print": {
    label: "Serial.print",
    detail: "\u041D\u0430\u043F\u0435\u0447\u0430\u0442\u0430\u0442\u044C \u0431\u0435\u0437 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0430",
    insertText: "Serial.print(value);",
    example: "Serial.print(value);",
    lineComplete: true
  },
  "Serial.println": {
    label: "Serial.println",
    detail: "\u041D\u0430\u043F\u0435\u0447\u0430\u0442\u0430\u0442\u044C \u0441 \u043D\u043E\u0432\u043E\u0439 \u0441\u0442\u0440\u043E\u043A\u0438",
    insertText: "Serial.println(value);",
    example: "Serial.println(value);",
    lineComplete: true
  },
  "Serial.available": {
    label: "Serial.available",
    detail: "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0432\u0445\u043E\u0434\u044F\u0449\u0438\u0435 \u0434\u0430\u043D\u043D\u044B\u0435",
    insertText: "int available = Serial.available();",
    example: "Serial.available()",
    lineComplete: true
  },
  "Serial.read": {
    label: "Serial.read",
    detail: "\u041F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u0432\u0445\u043E\u0434\u044F\u0449\u0438\u0435 \u0434\u0430\u043D\u043D\u044B\u0435",
    insertText: "int incoming = Serial.read();",
    example: "Serial.read()",
    lineComplete: true
  },
  HIGH: {
    label: "HIGH",
    detail: "\u0412\u044B\u0441\u043E\u043A\u0438\u0439 \u043B\u043E\u0433\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u0443\u0440\u043E\u0432\u0435\u043D\u044C",
    insertText: "HIGH",
    example: "digitalWrite(13, HIGH);",
    lineComplete: false
  },
  LOW: {
    label: "LOW",
    detail: "\u041D\u0438\u0437\u043A\u0438\u0439 \u043B\u043E\u0433\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u0443\u0440\u043E\u0432\u0435\u043D\u044C",
    insertText: "LOW",
    example: "digitalWrite(13, LOW);",
    lineComplete: false
  },
  INPUT: {
    label: "INPUT",
    detail: "\u0420\u0435\u0436\u0438\u043C \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0433\u043E \u0432\u0445\u043E\u0434\u0430",
    insertText: "INPUT",
    example: "pinMode(2, INPUT);",
    lineComplete: false
  },
  INPUT_PULLUP: {
    label: "INPUT_PULLUP",
    detail: "\u0412\u0445\u043E\u0434 \u0441\u043E \u0432\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u043E\u0439 \u043F\u043E\u0434\u0442\u044F\u0436\u043A\u043E\u0439",
    insertText: "INPUT_PULLUP",
    example: "pinMode(2, INPUT_PULLUP);",
    lineComplete: false
  },
  OUTPUT: {
    label: "OUTPUT",
    detail: "\u0420\u0435\u0436\u0438\u043C \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0433\u043E \u0432\u044B\u0445\u043E\u0434\u0430",
    insertText: "OUTPUT",
    example: "pinMode(13, OUTPUT);",
    lineComplete: false
  },
  LED_BUILTIN: {
    label: "LED_BUILTIN",
    detail: "\u0412\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u044B\u0439 \u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434 \u043F\u043B\u0430\u0442\u044B",
    insertText: "LED_BUILTIN",
    example: "digitalWrite(LED_BUILTIN, HIGH);",
    lineComplete: false
  }
};
const ARDUINO_COMPLETIONS = Object.values(
  COMPLETION_DEFINITIONS
).map((completion) => ({
  ...completion,
  support: "reference"
}));
function identifierKind(identifier) {
  if (KEYWORDS.has(identifier)) return "keyword";
  if (TYPES.has(identifier)) return "type";
  if (CONSTANTS.has(identifier)) return "constant";
  if (BUILTINS.has(identifier)) return "builtin";
  return "plain";
}
function tokenizeArduinoSource(source) {
  let blockComment = false;
  return source.split("\n").map((line) => {
    const tokens = [];
    let index = 0;
    const push = (kind, text) => {
      if (!text) return;
      const previous = tokens.at(-1);
      if (previous?.kind === kind) {
        tokens[tokens.length - 1] = { kind, text: previous.text + text };
      } else {
        tokens.push({ kind, text });
      }
    };
    if (!blockComment && /^\s*#/.test(line)) {
      return [{ kind: "preprocessor", text: line }];
    }
    while (index < line.length) {
      if (blockComment) {
        const end = line.indexOf("*/", index);
        if (end < 0) {
          push("comment", line.slice(index));
          index = line.length;
        } else {
          push("comment", line.slice(index, end + 2));
          index = end + 2;
          blockComment = false;
        }
        continue;
      }
      if (line.startsWith("//", index)) {
        push("comment", line.slice(index));
        break;
      }
      if (line.startsWith("/*", index)) {
        blockComment = true;
        continue;
      }
      const character = line[index];
      if (character === '"' || character === "'") {
        const quote = character;
        let end = index + 1;
        while (end < line.length) {
          if (line[end] === "\\") end += 2;
          else if (line[end] === quote) {
            end += 1;
            break;
          } else end += 1;
        }
        push("string", line.slice(index, end));
        index = end;
        continue;
      }
      const remainder = line.slice(index);
      const number = /^(?:0[xX][\dA-Fa-f]+|0[bB][01]+|\d+(?:\.\d+)?)(?:[uUlLfF]+)?/.exec(remainder);
      if (number) {
        push("number", number[0]);
        index += number[0].length;
        continue;
      }
      const identifier = /^[A-Za-z_]\w*/.exec(remainder);
      if (identifier) {
        push(identifierKind(identifier[0]), identifier[0]);
        index += identifier[0].length;
        continue;
      }
      push("plain", character);
      index += 1;
    }
    return tokens;
  });
}
function arduinoCompletionsAt(source, cursor, limit = 7) {
  const beforeCursor = source.slice(0, cursor);
  const match = /(?<![\w.])(?:(?:Serial|Servo)\.)?[A-Za-z_]\w*$/i.exec(beforeCursor);
  if (!match || match[0].length < 2) return null;
  const prefix = match[0].toLowerCase();
  const items = ARDUINO_COMPLETIONS.filter(
    (item) => item.label.toLowerCase().startsWith(prefix)
  ).slice(0, limit);
  return items.length > 0 ? { from: cursor - match[0].length, items } : null;
}
function insertArduinoCompletion(source, from, cursor, completion, key) {
  const safeFrom = Math.max(0, Math.min(source.length, Math.trunc(from)));
  const safeCursor = Math.max(safeFrom, Math.min(source.length, Math.trunc(cursor)));
  const lineStart = source.lastIndexOf("\n", safeFrom - 1) + 1;
  const indentation = /^[\t ]*/.exec(source.slice(lineStart, safeFrom))?.[0] ?? "";
  const lineEnd = source.indexOf("\n", safeCursor);
  const currentLineEnd = lineEnd < 0 ? source.length : lineEnd;
  const afterCursorOnLine = source.slice(safeCursor, currentLineEnd);
  const completesLine = key === "Enter" && completion.lineComplete && afterCursorOnLine.trim().length === 0;
  if (completesLine) {
    const rest = lineEnd < 0 ? "" : source.slice(lineEnd);
    const insertion = `${completion.insertText}
${indentation}`;
    return {
      source: `${source.slice(0, safeFrom)}${insertion}${rest}`,
      cursor: safeFrom + insertion.length
    };
  }
  return {
    source: `${source.slice(0, safeFrom)}${completion.insertText}${source.slice(safeCursor)}`,
    cursor: safeFrom + completion.insertText.length
  };
}
export {
  ARDUINO_COMPLETIONS,
  arduinoCompletionsAt,
  insertArduinoCompletion,
  tokenizeArduinoSource
};

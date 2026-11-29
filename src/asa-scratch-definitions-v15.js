// Generated from the unchanged ASA Lab source. Only import locations and TS syntax differ.
import * as ScratchBlocks from "scratch-blocks";
import { arduinoBlockSupport } from "../assets/asa-lab-v15/source/arduino-block-support.ts";
import { arduinoBlockTooltip } from "../assets/asa-lab-v15/source/arduino-block-appearance.ts";
import {
  ARDUINO_DIGITAL_PIN_OPTIONS,
  ARDUINO_PWM_PIN_OPTIONS,
  ARDUINO_ANALOG_PIN_OPTIONS,
  ARDUINO_PIN_INPUTS
} from "../assets/asa-lab-v15/source/arduino-block-schema.ts";
const DIGITAL_PINS = ARDUINO_DIGITAL_PIN_OPTIONS;
const PWM_PINS = ARDUINO_PWM_PIN_OPTIONS;
const ANALOG_PINS = ARDUINO_ANALOG_PIN_OPTIONS;
const LEVELS = [
  ["\u0412\u042B\u0421\u041E\u041A\u0418\u0419", "HIGH"],
  ["\u041D\u0418\u0417\u041A\u0418\u0419", "LOW"]
];
const OUTPUT = "#4c97ff";
const INPUT = "#9966ff";
const COMMENT = "#8e8e8e";
const CONTROL = "#ffab19";
const DATA = "#40bf4a";
const VARIABLES = "#cf63cf";
const UNSUPPORTED_BLOCK = "#59636b";
let registered = false;
function registerArduinoBlockDefinitions() {
  ScratchBlocks.ScratchMsgs.setLocale("ru");
  if (registered) return;
  registered = true;
  const definitions = [
    ...[
      ["asa_pin", DIGITAL_PINS],
      ["asa_pwm_pin", PWM_PINS],
      ["asa_analog_pin", ANALOG_PINS]
    ].map(([type, options]) => ({
      type,
      message0: "%1",
      args0: [{ type: "field_dropdown", name: "VALUE", options }],
      output: "Number",
      colour: DATA
    })),
    {
      type: "asa_setup",
      message0: "\u0432 \u043D\u0430\u0447\u0430\u043B\u0435",
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: CONTROL,
      extensions: ["shape_hat"],
      tooltip: "\u041A\u043E\u043C\u0430\u043D\u0434\u044B, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u044E\u0442\u0441\u044F \u043E\u0434\u0438\u043D \u0440\u0430\u0437 \u043F\u0440\u0438 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0438 Arduino."
    },
    {
      type: "asa_loop",
      message0: "\u0434\u043E\u043B\u0433\u043E\u0435 \u0432\u0440\u0435\u043C\u044F",
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      colour: CONTROL,
      extensions: ["shape_hat"],
      tooltip: "\u041A\u043E\u043C\u0430\u043D\u0434\u044B, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 Arduino \u043F\u043E\u0432\u0442\u043E\u0440\u044F\u0435\u0442 \u043D\u0435\u043F\u0440\u0435\u0440\u044B\u0432\u043D\u043E."
    },
    {
      type: "asa_wait",
      message0: "\u043E\u0436\u0438\u0434\u0430\u0442\u044C %1 %2",
      args0: [
        { type: "input_value", name: "TIME", check: "Number" },
        {
          type: "field_dropdown",
          name: "UNIT",
          options: [
            ["\u0441", "SECONDS"],
            ["\u043C\u0441", "MILLISECONDS"],
            ["\u043C\u043A\u0441", "MICROSECONDS"]
          ]
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: CONTROL,
      tooltip: "\u041F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u0435\u0442 \u043F\u0440\u043E\u0433\u0440\u0430\u043C\u043C\u0443 \u043D\u0430 \u0443\u043A\u0430\u0437\u0430\u043D\u043D\u043E\u0435 \u0432\u0440\u0435\u043C\u044F."
    },
    {
      type: "asa_repeat",
      message0: "\u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C %1 \u0440\u0430\u0437",
      args0: [{ type: "input_value", name: "COUNT", check: "Number" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      previousStatement: null,
      nextStatement: null,
      colour: CONTROL
    },
    {
      type: "asa_forever",
      message0: "\u043F\u043E\u0432\u0442\u043E\u0440\u044F\u0442\u044C \u0432\u0441\u0435\u0433\u0434\u0430",
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      previousStatement: null,
      colour: CONTROL
    },
    {
      type: "asa_if",
      message0: "\u0435\u0441\u043B\u0438 %1 \u0442\u043E",
      args0: [{ type: "input_value", name: "CONDITION", check: "Boolean" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      previousStatement: null,
      nextStatement: null,
      colour: CONTROL
    },
    {
      type: "asa_if_else",
      message0: "\u0435\u0441\u043B\u0438 %1 \u0442\u043E",
      args0: [{ type: "input_value", name: "CONDITION", check: "Boolean" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      message2: "\u0438\u043D\u0430\u0447\u0435",
      message3: "%1",
      args3: [{ type: "input_statement", name: "ELSE" }],
      previousStatement: null,
      nextStatement: null,
      colour: CONTROL
    },
    {
      type: "asa_while",
      message0: "\u043F\u043E\u043A\u0430 %1",
      args0: [{ type: "input_value", name: "CONDITION", check: "Boolean" }],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      previousStatement: null,
      nextStatement: null,
      colour: CONTROL
    },
    {
      type: "asa_for",
      message0: "\u0441\u0447\u0438\u0442\u0430\u0442\u044C %1 \u043F\u043E %2 \u0434\u043B\u044F %3 \u0441 %4 \u0434\u043E %5 \u0434\u0435\u043B\u0430\u0442\u044C",
      args0: [
        {
          type: "field_dropdown",
          name: "DIRECTION",
          options: [
            ["\u0432\u0432\u0435\u0440\u0445", "UP"],
            ["\u0432\u043D\u0438\u0437", "DOWN"]
          ]
        },
        { type: "input_value", name: "STEP", check: "Number" },
        { type: "field_input", name: "NAME", text: "i" },
        { type: "input_value", name: "FROM", check: "Number" },
        { type: "input_value", name: "TO", check: "Number" }
      ],
      message1: "%1",
      args1: [{ type: "input_statement", name: "DO" }],
      previousStatement: null,
      nextStatement: null,
      colour: CONTROL
    },
    {
      type: "asa_builtin_led",
      message0: "\u043D\u0430\u0437\u043D\u0430\u0447\u0438\u0442\u044C \u0432\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u044B\u0439 \u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434 \u043D\u0430 %1",
      args0: [{ type: "input_value", name: "LEVEL" }],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_digital_write",
      message0: "\u043D\u0430\u0437\u043D\u0430\u0447\u0438\u0442\u044C \u0432\u044B\u0432\u043E\u0434 %1 \u043D\u0430 %2",
      args0: [
        { type: "field_dropdown", name: "PIN", options: DIGITAL_PINS },
        { type: "input_value", name: "LEVEL" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_analog_write",
      message0: "\u043D\u0430\u0437\u043D\u0430\u0447\u0438\u0442\u044C \u0428\u0418\u041C-\u0432\u044B\u0432\u043E\u0434 %1 \u043D\u0430 %2",
      args0: [
        { type: "field_dropdown", name: "PIN", options: PWM_PINS },
        { type: "input_value", name: "VALUE", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_servo_write",
      message0: "\u043F\u043E\u0432\u0435\u0440\u043D\u0443\u0442\u044C \u0441\u0435\u0440\u0432\u043E\u043F\u0440\u0438\u0432\u043E\u0434 \u043D\u0430 \u0432\u044B\u0432\u043E\u0434\u0435 %1 \u043D\u0430 %2\xB0",
      args0: [
        { type: "field_dropdown", name: "PIN", options: DIGITAL_PINS },
        { type: "input_value", name: "ANGLE", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_tone",
      message0: "\u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0441\u0442\u0438 %1 \u0413\u0446 \u043D\u0430 \u0432\u044B\u0432\u043E\u0434\u0435 %2",
      args0: [
        { type: "input_value", name: "FREQUENCY", check: "Number" },
        { type: "field_dropdown", name: "PIN", options: DIGITAL_PINS }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_play_note",
      message0: "\u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0441\u0442\u0438 \u0437\u0430\u043F\u0438\u0441\u044C \u043D\u0430 \u0432\u044B\u0432\u043E\u0434\u0435 %1",
      args0: [{ type: "field_dropdown", name: "PIN", options: DIGITAL_PINS }],
      message1: "\u0441 \u0442\u043E\u043D\u043E\u043C %1 \u0413\u0446 \u0432 \u0442\u0435\u0447\u0435\u043D\u0438\u0435 %2 \u0441",
      args1: [
        { type: "input_value", name: "FREQUENCY", check: "Number" },
        { type: "input_value", name: "DURATION", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_no_tone",
      message0: "\u0432\u044B\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0434\u0438\u043D\u0430\u043C\u0438\u043A \u043D\u0430 \u0432\u044B\u0432\u043E\u0434\u0435 %1",
      args0: [{ type: "field_dropdown", name: "PIN", options: DIGITAL_PINS }],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_serial_print",
      message0: "\u0432\u044B\u0432\u0435\u0441\u0442\u0438 \u043D\u0430 \u043C\u043E\u043D\u0438\u0442\u043E\u0440 %1 %2",
      args0: [
        { type: "input_value", name: "TEXT" },
        {
          type: "field_dropdown",
          name: "ENDING",
          options: [
            ["\u0441 \u043D\u043E\u0432\u043E\u0439 \u0441\u0442\u0440\u043E\u043A\u0438", "LINE"],
            ["\u0431\u0435\u0437 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0430", "NONE"]
          ]
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_rgb_write",
      inputsInline: true,
      message0: "RGB: \u0432\u044B\u0432\u043E\u0434\u044B R %1 G %2 B %3 %4",
      args0: [
        { type: "field_dropdown", name: "R_PIN", options: PWM_PINS },
        { type: "field_dropdown", name: "G_PIN", options: PWM_PINS },
        { type: "field_dropdown", name: "B_PIN", options: PWM_PINS },
        { type: "input_end_row" }
      ],
      message1: "\u044F\u0440\u043A\u043E\u0441\u0442\u044C R %1 G %2 B %3",
      args1: [
        { type: "input_value", name: "R", check: "Number" },
        { type: "input_value", name: "G", check: "Number" },
        { type: "input_value", name: "B", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_lcd_setup",
      message0: "\u043D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0416\u041A-\u044D\u043A\u0440\u0430\u043D: RS %1 E %2 D4 %3",
      args0: ["RS", "E", "D4"].map((name, index) => ({
        type: "field_dropdown",
        name,
        options: DIGITAL_PINS,
        value: String([12, 11, 5, 4, 3, 2][index])
      })),
      message1: "D5 %1 D6 %2 D7 %3",
      args1: ["D5", "D6", "D7"].map((name, index) => ({
        type: "field_dropdown",
        name,
        options: DIGITAL_PINS,
        value: String([4, 3, 2][index])
      })),
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_lcd_print",
      message0: "\u043F\u0435\u0447\u0430\u0442\u0430\u0442\u044C \u043D\u0430 \u0416\u041A-\u044D\u043A\u0440\u0430\u043D %1",
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_lcd_cursor",
      message0: "\u0437\u0430\u0434\u0430\u0442\u044C \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043D\u0430 \u0416\u041A-\u044D\u043A\u0440\u0430\u043D\u0435 \u0441\u0442\u043E\u043B\u0431\u0435\u0446 %1 \u0441\u0442\u0440\u043E\u043A\u0430 %2",
      args0: [
        { type: "input_value", name: "COLUMN", check: "Number" },
        { type: "input_value", name: "ROW", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_lcd_clear",
      message0: "\u043D\u0430 \u0416\u041A-\u044D\u043A\u0440\u0430\u043D\u0435 \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u044D\u043A\u0440\u0430\u043D",
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_lcd_i2c_setup",
      message0: "\u043D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0442\u0438\u043F \u0416\u041A-\u044D\u043A\u0440\u0430\u043D\u0430 %1",
      args0: [
        {
          type: "field_dropdown",
          name: "SIZE",
          options: [
            ["16 \xD7 2", "16X2"],
            ["20 \xD7 4", "20X4"]
          ]
        }
      ],
      message1: "\u0434\u043B\u044F I2C \u0441 \u0430\u0434\u0440\u0435\u0441\u043E\u043C %1",
      args1: [
        {
          type: "field_dropdown",
          name: "ADDRESS",
          options: [
            ["32 (0x20)", "0x20"],
            ["39 (0x27)", "0x27"],
            ["63 (0x3F)", "0x3F"]
          ]
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_7seg_setup",
      message0: "\u043D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0442\u0438\u043F \u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434\u043D\u043E\u0433\u043E \u044D\u043A\u0440\u0430\u043D\u0430 %1",
      args0: [
        {
          type: "field_dropdown",
          name: "DISPLAY",
          options: [
            ["1", "1"],
            ["2", "2"]
          ]
        }
      ],
      message1: "\u0434\u043B\u044F 7-\u0441\u0435\u0433\u043C\u0435\u043D\u0442\u043D\u044B\u0445 \u0447\u0430\u0441\u043E\u0432 \u0441 \u0430\u0434\u0440\u0435\u0441\u043E\u043C %1",
      args1: [
        {
          type: "field_dropdown",
          name: "ADDRESS",
          options: [
            ["112 (0x70)", "0x70"],
            ["113 (0x71)", "0x71"],
            ["114 (0x72)", "0x72"]
          ]
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_7seg_print",
      message0: "\u043F\u0435\u0447\u0430\u0442\u0430\u0442\u044C \u043D\u0430 \u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434\u043D\u044B\u0439 \u044D\u043A\u0440\u0430\u043D %1 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 %2",
      args0: [
        {
          type: "field_dropdown",
          name: "DISPLAY",
          options: [
            ["1", "1"],
            ["2", "2"]
          ]
        },
        { type: "input_value", name: "VALUE", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_7seg_clear",
      message0: "\u043D\u0430 \u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434\u043D\u043E\u043C \u044D\u043A\u0440\u0430\u043D\u0435 %1 \u043E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u044D\u043A\u0440\u0430\u043D",
      args0: [
        {
          type: "field_dropdown",
          name: "DISPLAY",
          options: [
            ["1", "1"],
            ["2", "2"]
          ]
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_neopixel_setup",
      message0: "\u043D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434\u043D\u0443\u044E \u043B\u0435\u043D\u0442\u0443",
      message1: "\u0432\u044B\u0432\u043E\u0434 %1 \u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434\u043E\u0432 %2",
      args1: [
        { type: "field_dropdown", name: "PIN", options: DIGITAL_PINS },
        { type: "input_value", name: "COUNT", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_neopixel_set",
      message0: "\u0441\u0432\u0435\u0442\u043E\u0434\u0438\u043E\u0434 %1 \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C R %2 G %3 B %4",
      args0: [
        { type: "input_value", name: "INDEX", check: "Number" },
        { type: "input_value", name: "R", check: "Number" },
        { type: "input_value", name: "G", check: "Number" },
        { type: "input_value", name: "B", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: OUTPUT
    },
    {
      type: "asa_digital_read",
      message0: "\u0441\u0447\u0438\u0442\u0430\u0442\u044C \u0446\u0438\u0444\u0440\u043E\u0432\u043E\u0439 \u0432\u044B\u0432\u043E\u0434 %1",
      args0: [{ type: "field_dropdown", name: "PIN", options: DIGITAL_PINS }],
      output: "Boolean",
      colour: INPUT
    },
    {
      type: "asa_analog_read",
      message0: "\u0441\u0447\u0438\u0442\u0430\u0442\u044C \u0430\u043D\u0430\u043B\u043E\u0433\u043E\u0432\u044B\u0439 \u0432\u044B\u0432\u043E\u0434 %1",
      args0: [{ type: "field_dropdown", name: "PIN", options: ANALOG_PINS }],
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_ultrasonic",
      message0: "\u0440\u0430\u0441\u0441\u0442\u043E\u044F\u043D\u0438\u0435, \u0441\u043C: \u0442\u0440\u0438\u0433\u0433\u0435\u0440 %1 \u044D\u0445\u043E %2",
      args0: [
        { type: "field_dropdown", name: "TRIG", options: DIGITAL_PINS },
        { type: "field_dropdown", name: "ECHO", options: DIGITAL_PINS }
      ],
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_pulse_in",
      message0: "\u0434\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C \u0438\u043C\u043F\u0443\u043B\u044C\u0441\u0430 \u043D\u0430 \u0432\u044B\u0432\u043E\u0434\u0435 %1 \u0443\u0440\u043E\u0432\u043D\u044F %2",
      args0: [
        { type: "field_dropdown", name: "PIN", options: DIGITAL_PINS },
        { type: "input_value", name: "LEVEL" }
      ],
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_millis",
      message0: "\u0432\u0440\u0435\u043C\u044F \u0441 \u0437\u0430\u043F\u0443\u0441\u043A\u0430, \u043C\u0441",
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_temperature",
      message0: "\u0442\u0435\u043C\u043F\u0435\u0440\u0430\u0442\u0443\u0440\u0430 TMP36 \u043D\u0430 %1, \xB0C",
      args0: [{ type: "field_dropdown", name: "PIN", options: ANALOG_PINS }],
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_servo_read",
      message0: "\u0441\u0447\u0438\u0442\u0430\u0442\u044C \u0433\u0440\u0430\u0434\u0443\u0441\u044B \u043F\u043E\u0432\u043E\u0440\u043E\u0442\u0430 \u0441\u0435\u0440\u0432\u043E\u043F\u0440\u0438\u0432\u043E\u0434\u0430 \u043D\u0430 \u0432\u044B\u0432\u043E\u0434\u0435 %1",
      args0: [{ type: "field_dropdown", name: "PIN", options: DIGITAL_PINS }],
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_serial_available",
      message0: "\u043A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u043F\u043E\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u043D\u044B\u0445 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432",
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_serial_read",
      message0: "\u0441\u0447\u0438\u0442\u0430\u0442\u044C \u0438\u0437 \u043F\u043E\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u043D\u043E\u0433\u043E \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430",
      output: "Number",
      colour: INPUT
    },
    {
      type: "asa_ir_read",
      message0: "\u0441\u0447\u0438\u0442\u0430\u0442\u044C \u0434\u0430\u043D\u043D\u044B\u0435 \u0438\u043D\u0444\u0440\u0430\u043A\u0440\u0430\u0441\u043D\u043E\u0433\u043E \u0434\u0430\u0442\u0447\u0438\u043A\u0430 \u043D\u0430 \u0432\u044B\u0432\u043E\u0434\u0435 %1",
      args0: [{ type: "field_dropdown", name: "PIN", options: DIGITAL_PINS }],
      output: "Boolean",
      colour: INPUT
    },
    {
      type: "asa_number",
      message0: "%1",
      args0: [{ type: "field_number", name: "VALUE", value: "0" }],
      output: "Number",
      colour: DATA
    },
    {
      type: "asa_text",
      message0: "%1",
      args0: [{ type: "field_input", name: "VALUE", text: "\u0442\u0435\u043A\u0441\u0442" }],
      output: "String",
      colour: DATA
    },
    ...["ADD", "MINUS", "MULTIPLY", "DIVIDE", "MODULO"].map((operation) => ({
      type: `asa_math_${operation.toLowerCase()}`,
      message0: `%1 ${operation === "ADD" ? "+" : operation === "MINUS" ? "\u2212" : operation === "MULTIPLY" ? "\xD7" : operation === "DIVIDE" ? "\xF7" : "mod"} %2`,
      args0: [
        { type: "input_value", name: "A", check: "Number" },
        { type: "input_value", name: "B", check: "Number" }
      ],
      inputsInline: true,
      output: "Number",
      colour: DATA
    })),
    ...["LT", "EQ", "GT"].map((operation) => ({
      type: `asa_compare_${operation.toLowerCase()}`,
      message0: `%1 ${operation === "LT" ? "<" : operation === "EQ" ? "=" : ">"} %2`,
      args0: [
        { type: "input_value", name: "A" },
        { type: "input_value", name: "B" }
      ],
      inputsInline: true,
      output: "Boolean",
      colour: DATA
    })),
    {
      type: "asa_logic_and",
      message0: "%1 \u0438 %2",
      args0: [
        { type: "input_value", name: "A", check: "Boolean" },
        { type: "input_value", name: "B", check: "Boolean" }
      ],
      inputsInline: true,
      output: "Boolean",
      colour: DATA
    },
    {
      type: "asa_logic_or",
      message0: "%1 \u0438\u043B\u0438 %2",
      args0: [
        { type: "input_value", name: "A", check: "Boolean" },
        { type: "input_value", name: "B", check: "Boolean" }
      ],
      inputsInline: true,
      output: "Boolean",
      colour: DATA
    },
    {
      type: "asa_logic_not",
      message0: "\u043D\u0435 %1",
      args0: [{ type: "input_value", name: "VALUE", check: "Boolean" }],
      output: "Boolean",
      colour: DATA
    },
    {
      type: "asa_random",
      message0: "\u0441\u043B\u0443\u0447\u0430\u0439\u043D\u043E\u0435 \u043E\u0442 %1 \u0434\u043E %2",
      args0: [
        { type: "input_value", name: "MIN", check: "Number" },
        { type: "input_value", name: "MAX", check: "Number" }
      ],
      output: "Number",
      colour: DATA
    },
    {
      type: "asa_map",
      message0: "\u043F\u0435\u0440\u0435\u0432\u0435\u0441\u0442\u0438 %1 \u0438\u0437 %2\u2026%3 \u0432 %4\u2026%5",
      args0: [
        { type: "input_value", name: "VALUE", check: "Number" },
        { type: "input_value", name: "FROM_LOW", check: "Number" },
        { type: "input_value", name: "FROM_HIGH", check: "Number" },
        { type: "input_value", name: "TO_LOW", check: "Number" },
        { type: "input_value", name: "TO_HIGH", check: "Number" }
      ],
      output: "Number",
      colour: DATA
    },
    {
      type: "asa_constrain",
      message0: "\u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0438\u0442\u044C %1 \u0434\u0438\u0430\u043F\u0430\u0437\u043E\u043D\u043E\u043C \u043E\u0442 %2 \u0434\u043E %3",
      args0: [
        { type: "input_value", name: "VALUE", check: "Number" },
        { type: "input_value", name: "MIN", check: "Number" },
        { type: "input_value", name: "MAX", check: "Number" }
      ],
      output: "Number",
      colour: DATA
    },
    {
      type: "asa_abs",
      message0: "abs %1",
      args0: [{ type: "input_value", name: "VALUE", check: "Number" }],
      output: "Number",
      colour: DATA
    },
    {
      type: "asa_level",
      message0: "%1",
      args0: [{ type: "field_dropdown", name: "LEVEL", options: LEVELS }],
      output: "Boolean",
      colour: DATA
    },
    {
      type: "asa_var_get",
      message0: "\u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0435 %1",
      args0: [
        {
          type: "field_variable",
          name: "NAME",
          variableTypes: [ScratchBlocks.SCALAR_VARIABLE_TYPE],
          defaultType: ScratchBlocks.SCALAR_VARIABLE_TYPE
        }
      ],
      output: null,
      colour: VARIABLES
    },
    {
      type: "asa_var_set",
      message0: "\u0437\u0430\u0434\u0430\u0442\u044C %1 \u0440\u0430\u0432\u043D\u044B\u043C %2",
      args0: [
        {
          type: "field_variable",
          name: "NAME",
          variableTypes: [ScratchBlocks.SCALAR_VARIABLE_TYPE],
          defaultType: ScratchBlocks.SCALAR_VARIABLE_TYPE
        },
        { type: "input_value", name: "VALUE" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: VARIABLES
    },
    {
      type: "asa_var_change",
      message0: "\u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C %1 \u043D\u0430 %2",
      args0: [
        {
          type: "field_variable",
          name: "NAME",
          variableTypes: [ScratchBlocks.SCALAR_VARIABLE_TYPE],
          defaultType: ScratchBlocks.SCALAR_VARIABLE_TYPE
        },
        { type: "input_value", name: "VALUE", check: "Number" }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: VARIABLES
    },
    {
      type: "asa_comment",
      message0: "\u0437\u0430\u043C\u0435\u0447\u0430\u043D\u0438\u0435 %1",
      args0: [{ type: "field_input", name: "TEXT", text: "\u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435" }],
      previousStatement: null,
      nextStatement: null,
      colour: COMMENT
    }
  ];
  const annotatedDefinitions = definitions.map((definition) => {
    const blockType = typeof definition["type"] === "string" ? definition["type"] : "";
    if ("output" in definition) {
      definition["outputShape"] = definition["output"] === "Boolean" ? ScratchBlocks.OUTPUT_SHAPE_HEXAGONAL : ScratchBlocks.OUTPUT_SHAPE_ROUND;
      definition["inputsInline"] = true;
    } else if (definition["args0"]) {
      definition["inputsInline"] = true;
    }
    for (const [key, argumentsList] of Object.entries(definition)) {
      if (!key.startsWith("args") || !Array.isArray(argumentsList)) continue;
      definition[key] = argumentsList.map(
        (entry) => typeof entry["name"] === "string" && ARDUINO_PIN_INPUTS[blockType]?.[entry["name"]] ? { type: "input_value", name: entry["name"], check: "Number" } : entry
      );
    }
    definition["tooltip"] = arduinoBlockTooltip(blockType);
    if (["asa_pin", "asa_pwm_pin", "asa_analog_pin", "asa_level"].includes(blockType)) {
      delete definition["colour"];
      definition["style"] = "operators";
    }
    const support = arduinoBlockSupport(blockType);
    if (support.status === "supported") return definition;
    return {
      ...definition,
      ...support.status === "unsupported" ? { colour: UNSUPPORTED_BLOCK } : {}
    };
  });
  ScratchBlocks.defineBlocksWithJsonArray(annotatedDefinitions);
}
export {
  registerArduinoBlockDefinitions
};

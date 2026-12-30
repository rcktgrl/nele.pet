// Keyboard keys. any = one player, wasd / arrows = two players sharing a keyboard.
export const KEYS = {
  "any": {
    "boost": ["ShiftLeft", "ShiftRight"],
    "other": ["KeyF"],
    "next": ["KeyX"],
    "left": ["KeyA", "ArrowLeft"],
    "right": ["KeyD", "ArrowRight"],
    "slide": ["Space"],
    "gas": ["KeyW", "ArrowUp"],
    "brake": ["KeyS", "ArrowDown"],
    "up": ["KeyE"],
    "down": ["KeyQ"],
    "view": ["KeyC"],
    "reset": ["KeyR"],
    "back": ["KeyB"]
  },
  "wasd": {
    "boost": ["ShiftLeft"],
    "other": ["KeyF"],
    "next": ["KeyX"],
    "left": ["KeyA"],
    "right": ["KeyD"],
    "slide": ["Space"],
    "gas": ["KeyW"],
    "brake": ["KeyS"],
    "up": ["KeyE"],
    "down": ["KeyQ"],
    "view": ["KeyC"],
    "reset": ["KeyR"],
    "back": ["KeyB"]
  },
  "arrows": {
    "boost": ["ShiftRight"],
    "other": ["Slash", "Numpad0"],
    "next": ["Quote", "NumpadDecimal"],
    "left": ["ArrowLeft"],
    "right": ["ArrowRight"],
    "slide": ["End", "Numpad2"],
    "gas": ["ArrowUp"],
    "brake": ["ArrowDown"],
    "up": ["PageUp", "Numpad9"],
    "down": ["PageDown", "Numpad7"],
    "view": ["Period", "Numpad1"],
    "reset": ["Enter", "NumpadEnter"],
    "back": ["Comma", "Numpad3"]
  }
};

// Gamepad button numbers: 0=A 1=B 2=X 3=Y 4=LB 5=RB 6=LT 7=RT 8=Back 10=left stick click 11=right stick click. Sticks are not set here.
export const PAD_BUTTONS = {
  "up": 5,
  "down": 4,
  "view": 3,
  "reset": 8,
  "boost": 1,
  "next": 0,
  "gas": 7,
  "brake": 6,
  "slide": 10,
  "back": 11
};

// Key names shown on screen. If you change a key above, change its label too.
export const KEY_LABELS = {
  "any": {
    "steer": "A D",
    "gas": "W",
    "brake": "S",
    "slide": "Space",
    "gears": "Q E",
    "boost": "Shift",
    "other": "F",
    "next": "X",
    "view": "C",
    "back": "B",
    "reset": "R"
  },
  "arrows": {
    "steer": "← →",
    "gas": "↑",
    "brake": "↓",
    "slide": "End",
    "gears": "PgDn PgUp",
    "boost": "Right_Shift",
    "other": "Num_0",
    "next": "Num_,",
    "view": "Num_1",
    "back": "Num_3",
    "reset": "Enter"
  }
};

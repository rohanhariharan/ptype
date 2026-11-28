# Groovebox

A one-board drum machine for the **Waveshare ESP32-S3-Touch-LCD-4B**: 16 steps ×
8 tracks on the 4″ 480×480 touchscreen, all sound synthesised on the ESP32-S3,
out the ES8311 codec. No samples, no cloud, no phone.

```
┌────────────────────────────────────────┐
│  play    120                    -     + │
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  kick
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  snare
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  hat
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  clap
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  tom
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  bass
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  blip
│  █ █ █ █ █ █ █ █ █ █ █ █ █ █ █ █        │  zap
└────────────────────────────────────────┘
```

## Controls

| | |
| --- | --- |
| **play / stop** | start the pattern |
| **120** | tempo in BPM; `-` / `+` by 2 |
| Tap any cell | place or remove a hit, and hear that sound immediately |
| Hold a cell | cycle that row's sound preset (three synth variants, plus your recording) |
| **side button, tap** | next kit — every row changes sound at once |
| **side button, hold** | metronome on/off (a click on each quarter note, accented on the one) |
| **PWR button, short press** | play / stop — the button is the AXP2101's power key, read over I2C; holding it is still the hardware power-off |
| **rec** | record 2 s from the mic into the last-touched row, then it plays your take |
| **vol - / +** | output level in 10% steps; the header shows the number |
| **Rows** | kick, snare, hat, clap, tom, bass, blip, zap — top to bottom, by colour |

It boots with a demo beat loaded, so `play` is one tap away from music.

## Build and flash

ESP-IDF **v5.4+** (tested against v5.5.5; the Waveshare BSP is the same one
`device/` used).

```sh
. ~/esp/esp-idf/export.sh
cd groovebox
idf.py set-target esp32s3
idf.py build
idf.py -p /dev/tty.usbmodem* flash monitor
```

Plug into the **USB-to-UART** port (not the native USB port) to flash. Exit the
monitor with `Ctrl-]`. The component manager downloads the board BSP and LVGL
on the first build.

## How it works

- `main/audio.c` — the instrument. The audio task asks the codec for 128-frame
  blocks and advances the sequencer from a **sample counter**, so every hit
  lands exactly on the grid instead of drifting with a FreeRTOS timer. Eight
  one-shot voices (pitch-swept triangle for kick/tom, filtered noise for
  hat/snare/clap, saw bass, square blip/zap) are summed and soft-clipped. No
  `sinf` per sample — a triangle-sine approximation and multiplicative decay
  envelopes keep the load low enough to render 48 kHz stereo on one core.
- `main/ui.c` — LVGL v9 grid. Cells are plain objects with a click event; the
  playhead is a moving bar driven by a 20 ms timer reading the audio step.
- `main/main.c` — display up, audio up, UI up.

Pattern state is RAM only; a power cycle returns the demo beat. (A flash save
would go in NVS if this stays on the desk.)

## Notes

- Audio is configured **48 kHz stereo** at the BSP pinout. If the first flash is
  silent or pitched wrong, the fallback is the BSP default
  (`bsp_audio_init(NULL)` → 22.05 kHz mono); only `SR` and the `fs`/`i2s` blocks
  in `audio.c` change.
- `CONFIG_SPIRAM_FETCH_INSTRUCTIONS` / `RODATA` stay off; with them on the PSRAM
  heap pool comes up bad and the board boot-loops.
- No WiFi, no BLE — this is a toy, and the radios are off to keep the build and
  the power budget small.

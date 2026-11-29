# Dot frame

A 4-inch photo frame for the **Waveshare ESP32-S3-Touch-LCD-4B**, configured
from a browser at **box.local**: upload photos, set how long each stays, and
restyle the clock over them. Everything lives on the device; nothing talks to a
cloud service.

The clock has two looks:

- **Lock screen** — huge bold numerals (Inter Display Bold at 200 px, 160 px
  for five-character times), date above, both centred on the photo.
- **Compact** — a corner label on a dark plate, size and corner selectable.

## First boot

With no network saved, the frame broadcasts an open access point:

1. Join **box-setup**.
2. Open **http://192.168.4.1**.
3. Enter your network name and password, then *Join network*.

It restarts, joins your network, and answers at **http://box.local**.
Credentials are kept in NVS, so reflashing the app does not lose them.

If joining the AP is awkward, a local `main/secrets.h` can seed the network
instead (copy `secrets.h.example`); it is gitignored and only read when NVS has
no credentials.

## Using it

| | |
| --- | --- |
| Upload | pick JPEGs on the page; each is stored on the frame's flash |
| Thumbnail | tap to show that photo immediately |
| × | delete the photo |
| Next photo | advance the slideshow |
| Seconds per photo | 5–3600 |
| Style | Lock screen or Compact |
| Size / Position / Colour / 12-hour / Date | clock styling |
| Time zone | defaults to EST (UTC−5); *Use this device's time* takes the browser's current offset |

Settings are saved to NVS and applied within a second; no reboot.

## Build and flash

```sh
. ~/esp/esp-idf/export.sh
cd frame
idf.py set-target esp32s3
idf.py build
idf.py -p /dev/tty.usbmodem* flash monitor
```

Use the **USB-to-UART** port to flash; exit the monitor with `Ctrl-]`.

## Layout

```
frame/
├── main/
│   ├── main.c        boot: display, storage, network, http
│   ├── wifi.c        station + first-boot AP, NVS credentials, mDNS "box"
│   ├── web.c         http server, setup form, settings + photo API
│   ├── photos.c      SPIFFS, JPEG decode, cover-crop resize, slideshow
│   ├── ui.c          photo, clock styles, status card
│   ├── settings.c    NVS-backed settings struct
│   ├── index.html    the page at box.local (embedded into the binary)
│   └── fonts/        time_200.c, time_160.c — generated, uncompressed
├── partitions.csv    4M app + 11M photo storage
└── sdkconfig.defaults
```

## Notes

- Photos are decoded with the ROM TJPGD decoder into PSRAM, rotated as their
  EXIF Orientation tag says, rescaled by the
  largest power of two that still covers 480×480, then bilinear-resampled with a
  cover crop. Decoding a multi-megapixel JPEG blocks its core for several
  seconds, which is why the task watchdog timeout is 30 s.
- Fonts are generated with `lv_font_conv` using `--no-compress`: compressed
  glyphs (`bitmap_format = 1`) render as noise against this LVGL build.
- The HTTP server runs with `max_open_sockets = 8` and `LWIP_MAX_SOCKETS = 16`
  (httpd keeps 3 sockets internally); keep-alive is off so browsers cannot hoard
  the pool.
- The storage partition is SPIFFS, formatted on first mount.
- `CONFIG_SPIRAM_FETCH_INSTRUCTIONS` / `RODATA` stay off; with them on the PSRAM
  heap pool comes up bad and the board boot-loops.

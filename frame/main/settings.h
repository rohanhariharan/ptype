#pragma once

#include <stdbool.h>
#include <stdint.h>

typedef struct {
    uint32_t magic;
    uint32_t version;

    int      interval_s;     /* seconds each photo stays */
    int      clock_on;
    int      clock_style;    /* 0 compact, 1 lock screen */
    int      clock_24h;
    int      clock_size;     /* 0 small, 1 medium, 2 large */
    int      clock_corner;   /* 0 TL, 1 TR, 2 BL, 3 BR, 4 centre */
    int      show_date;
    int      tz_offset_min;  /* minutes east of UTC */
    uint32_t clock_color;    /* 0xRRGGBB */
} frame_settings_t;

#define FRAME_SETTINGS_MAGIC 0xF2A3E001u
#define FRAME_SETTINGS_VER   2u

void                  settings_load(void);
const frame_settings_t *settings_get(void);
frame_settings_t       *settings_mut(void);
void                   settings_save(void);
void                   settings_defaults(frame_settings_t *s);

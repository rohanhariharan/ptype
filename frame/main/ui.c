/*
 * ui.c — the panel: a photo, a clock, and a small status card until the first
 * photo arrives.
 *
 * Two clock styles:
 *   0  compact   — one label in the corner, on a dark plate
 *   1  lock      — date above, huge ultra-light numerals, like a lock screen
 */
#include "ui.h"

#include <stdio.h>
#include <string.h>
#include <time.h>

#include "settings.h"

#define PAPER   0x12151C
#define INK     0xE8EAEF
#define MUTED   0x8A93A3

#define STYLE_COMPACT 0
#define STYLE_LOCK    1

extern const lv_font_t time_200;   /* four characters: "7:18"  */
extern const lv_font_t time_160;   /* five characters:  "12:18" */

static lv_obj_t *s_img;
static lv_obj_t *s_clock;
static lv_obj_t *s_date;
static lv_obj_t *s_title;
static lv_obj_t *s_sub;
static uint32_t  s_style_sig = 0xFFFFFFFFu;

#define BASELINE_Y 232

static const lv_font_t *size_font(int s)
{
    switch (s) {
    case 0:  return &lv_font_montserrat_24;
    case 2:  return &lv_font_montserrat_48;
    default: return &lv_font_montserrat_32;
    }
}

static void apply_clock(void)
{
    const frame_settings_t *s = settings_get();

    uint32_t sig = (uint32_t)s->clock_on | ((uint32_t)s->clock_size << 1) |
                   ((uint32_t)s->clock_corner << 3) | ((uint32_t)s->clock_24h << 6) |
                   ((uint32_t)s->show_date << 7) | ((uint32_t)s->clock_style << 8) |
                   (s->clock_color << 12);
    if (sig == s_style_sig) return;
    s_style_sig = sig;

    if (!s->clock_on) {
        lv_obj_add_flag(s_clock, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(s_date, LV_OBJ_FLAG_HIDDEN);
        return;
    }
    lv_obj_clear_flag(s_clock, LV_OBJ_FLAG_HIDDEN);
    lv_obj_set_style_text_color(s_clock, lv_color_hex(s->clock_color), 0);

    if (s->clock_style == STYLE_LOCK) {
        /* No plate: the type sits straight on the photo. */
        lv_obj_set_style_bg_opa(s_clock, LV_OPA_TRANSP, 0);
        lv_obj_set_style_pad_hor(s_clock, 0, 0);
        lv_obj_set_style_pad_ver(s_clock, 0, 0);
        lv_obj_set_style_text_align(s_clock, LV_TEXT_ALIGN_CENTER, 0);

        lv_obj_clear_flag(s_date, LV_OBJ_FLAG_HIDDEN);
        lv_obj_set_style_text_color(s_date, lv_color_hex(s->clock_color), 0);
        lv_obj_set_style_text_opa(s_date, s->show_date ? LV_OPA_80 : LV_OPA_TRANSP, 0);
        lv_obj_align(s_date, LV_ALIGN_TOP_MID, 0, 46);
        return;
    }

    lv_obj_add_flag(s_date, LV_OBJ_FLAG_HIDDEN);
    lv_obj_set_style_bg_opa(s_clock, LV_OPA_40, 0);
    lv_obj_set_style_pad_hor(s_clock, 12, 0);
    lv_obj_set_style_pad_ver(s_clock, 6, 0);
    lv_obj_set_style_text_align(s_clock,
        (s->clock_corner == 1 || s->clock_corner == 3)
            ? LV_TEXT_ALIGN_RIGHT
            : (s->clock_corner == 4 ? LV_TEXT_ALIGN_CENTER : LV_TEXT_ALIGN_LEFT), 0);

    switch (s->clock_corner) {
    case 0: lv_obj_align(s_clock, LV_ALIGN_TOP_LEFT, 18, 18); break;
    case 1: lv_obj_align(s_clock, LV_ALIGN_TOP_RIGHT, -18, 18); break;
    case 2: lv_obj_align(s_clock, LV_ALIGN_BOTTOM_LEFT, 18, -18); break;
    case 4: lv_obj_align(s_clock, LV_ALIGN_CENTER, 0, 0); break;
    default: lv_obj_align(s_clock, LV_ALIGN_BOTTOM_RIGHT, -18, -18); break;
    }
}

static void clock_text(char *tbuf, size_t tlen, char *dbuf, size_t dlen,
                       int is_24h, int want_ampm)
{
    time_t now = time(NULL);
    strcpy(tbuf, "--:--");
    dbuf[0] = 0;
    if (now < 1700000000) return;

    const frame_settings_t *s = settings_get();
    time_t local = now + (time_t)s->tz_offset_min * 60;
    struct tm tm;
    gmtime_r(&local, &tm);

    strftime(tbuf, tlen, is_24h ? "%H:%M" : "%I:%M", &tm);
    if (tbuf[0] == '0') memmove(tbuf, tbuf + 1, strlen(tbuf));   /* 7:18, not 07:18 */
    if (!is_24h && want_ampm) {
        size_t l = strlen(tbuf);
        snprintf(tbuf + l, tlen - l, " %s", tm.tm_hour < 12 ? "am" : "pm");
    }

    char wd[8], mon[8], day[8];
    strftime(wd, sizeof(wd), "%a", &tm);
    strftime(mon, sizeof(mon), "%b", &tm);
    snprintf(day, sizeof(day), "%d", tm.tm_mday);
    snprintf(dbuf, dlen, "%s %s %s", wd, mon, day);
}

void ui_tick(void)
{
    apply_clock();

    const frame_settings_t *s = settings_get();
    if (!s->clock_on) return;

    char tbuf[32], dbuf[64];
    clock_text(tbuf, sizeof(tbuf), dbuf, sizeof(dbuf), s->clock_24h,
               s->clock_style == STYLE_COMPACT);

    if (s->clock_style == STYLE_LOCK) {
        if (strcmp(lv_label_get_text(s_clock), tbuf) != 0) {
            lv_label_set_text(s_clock, tbuf);
            const lv_font_t *f = (strlen(tbuf) <= 4) ? &time_200 : &time_160;
            lv_obj_set_style_text_font(s_clock, f, 0);
            /* Align by baseline so 7:18 and 12:18 sit on the same line. */
            lv_obj_align(s_clock, LV_ALIGN_TOP_MID, 0,
                         BASELINE_Y - f->line_height + f->base_line);
        }
        if (s->show_date && strcmp(lv_label_get_text(s_date), dbuf) != 0) {
            lv_label_set_text(s_date, dbuf);
        }
        return;
    }

    char buf[64];
    if (s->show_date) snprintf(buf, sizeof(buf), "%s\n%s", tbuf, dbuf);
    else              snprintf(buf, sizeof(buf), "%s", tbuf);

    if (strcmp(lv_label_get_text(s_clock), buf) != 0) {
        lv_label_set_text(s_clock, buf);
        lv_obj_set_style_text_font(s_clock, size_font(s->clock_size), 0);
    }
}

static void tick_cb(lv_timer_t *t)
{
    (void)t;
    ui_tick();
}

void ui_start(void)
{
    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, lv_color_hex(0x000000), 0);
    lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

    s_img = lv_image_create(scr);
    lv_obj_set_pos(s_img, 0, 0);
    lv_obj_set_size(s_img, 480, 480);
    lv_obj_add_flag(s_img, LV_OBJ_FLAG_HIDDEN);

    s_date = lv_label_create(scr);
    lv_label_set_text(s_date, "");
    lv_obj_set_style_text_font(s_date, &lv_font_montserrat_20, 0);
    lv_obj_set_style_text_letter_space(s_date, 1, 0);
    lv_obj_set_style_text_color(s_date, lv_color_hex(INK), 0);
    lv_obj_align(s_date, LV_ALIGN_TOP_MID, 0, 46);
    lv_obj_add_flag(s_date, LV_OBJ_FLAG_HIDDEN);

    s_clock = lv_label_create(scr);
    lv_label_set_text(s_clock, "--:--");
    lv_obj_set_style_text_color(s_clock, lv_color_hex(INK), 0);
    lv_obj_set_style_text_font(s_clock, &time_200, 0);
    lv_obj_set_style_text_align(s_clock, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_set_style_bg_color(s_clock, lv_color_hex(0x000000), 0);
    lv_obj_set_style_bg_opa(s_clock, LV_OPA_TRANSP, 0);
    lv_obj_set_style_radius(s_clock, 10, 0);
    lv_obj_align(s_clock, LV_ALIGN_TOP_MID, 0, BASELINE_Y - time_200.line_height + time_200.base_line);

    s_title = lv_label_create(scr);
    lv_label_set_text(s_title, "box.local");
    lv_obj_set_style_text_color(s_title, lv_color_hex(INK), 0);
    lv_obj_set_style_text_font(s_title, &lv_font_montserrat_32, 0);
    lv_obj_align(s_title, LV_ALIGN_CENTER, 0, -18);

    s_sub = lv_label_create(scr);
    lv_label_set_text(s_sub, "starting");
    lv_obj_set_style_text_color(s_sub, lv_color_hex(MUTED), 0);
    lv_obj_set_style_text_font(s_sub, &lv_font_montserrat_16, 0);
    lv_obj_set_style_text_align(s_sub, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_set_width(s_sub, 400);
    lv_obj_align(s_sub, LV_ALIGN_CENTER, 0, 34);

    lv_timer_create(tick_cb, 1000, NULL);
    ui_tick();
}

void ui_status(const char *line1, const char *line2)
{
    lv_label_set_text(s_title, line1);
    lv_label_set_text(s_sub, line2);
    lv_obj_clear_flag(s_title, LV_OBJ_FLAG_HIDDEN);
    lv_obj_clear_flag(s_sub, LV_OBJ_FLAG_HIDDEN);
}

void ui_set_image(const lv_image_dsc_t *dsc)
{
    lv_image_set_src(s_img, dsc);
    lv_obj_clear_flag(s_img, LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(s_title, LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(s_sub, LV_OBJ_FLAG_HIDDEN);
    lv_obj_invalidate(s_img);
}

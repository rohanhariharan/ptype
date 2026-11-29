/*
 * ui.c — the indicator face.
 *
 * One word, in Inter, on near-black: working / needs you / idle / error.
 * A pulse on the dot means the agent is still going; a hard blink means it is
 * blocked on you; a steady dot means nothing is happening.
 */
#include "ui.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

#include "esp_timer.h"

#define PAPER  0x12151C
#define INK    0xE8EAEF
#define MUTED  0x8A93A3
#define AMBER  0xFFB03D
#define EMBER  0xFF6A3D
#define MINT   0x7EE0A6
#define RED    0xFF5A5A

extern const lv_font_t ui_26;
extern const lv_font_t ui_72;

enum { ST_OFFLINE, ST_IDLE, ST_WORKING, ST_NEEDS, ST_ERROR, ST_COUNT };

static const char *WORDS[ST_COUNT]  = { "offline", "idle", "working", "needs you", "error" };
static const uint32_t COLORS[ST_COUNT] = { MUTED, MINT, AMBER, EMBER, RED };

static lv_obj_t *s_title;
static lv_obj_t *s_word;
static lv_obj_t *s_dot;
static lv_obj_t *s_elapsed;
static lv_obj_t *s_boot;

static int      s_state = ST_OFFLINE;
static int      s_base_elapsed;
static int64_t  s_recv_ms;
static bool     s_have;
static char     s_title_text[96];
static int64_t  s_last_draw_ms;

static void fmt_elapsed(int secs, char *buf, size_t n)
{
    if (secs < 0) secs = 0;
    if (secs < 60)       snprintf(buf, n, "%ds", secs);
    else if (secs < 3600) snprintf(buf, n, "%dm %02ds", secs / 60, secs % 60);
    else                  snprintf(buf, n, "%dh %02dm", secs / 3600, (secs % 3600) / 60);
}

static void paint(void)
{
    int st = s_state;
    lv_label_set_text(s_word, WORDS[st]);
    lv_obj_set_style_text_color(s_word, lv_color_hex(COLORS[st]), 0);
    lv_obj_set_style_bg_color(s_dot, lv_color_hex(COLORS[st]), 0);
    lv_label_set_text(s_title, s_title_text);
}

void ui_agent(const char *state, const char *title, int elapsed_s)
{
    s_have        = true;
    s_recv_ms     = esp_timer_get_time() / 1000;
    s_base_elapsed = elapsed_s;

    if (!state) state = "idle";
    if (strcmp(state, "working") == 0)      s_state = ST_WORKING;
    else if (strcmp(state, "needs") == 0)   s_state = ST_NEEDS;
    else if (strcmp(state, "error") == 0)   s_state = ST_ERROR;
    else                                    s_state = ST_IDLE;

    strncpy(s_title_text, title ? title : "", sizeof(s_title_text) - 1);
    s_title_text[sizeof(s_title_text) - 1] = 0;

    lv_obj_add_flag(s_boot, LV_OBJ_FLAG_HIDDEN);
    paint();
}

static void tick_cb(lv_timer_t *t)
{
    (void)t;
    int64_t now = esp_timer_get_time() / 1000;

    /* The bridge posts every couple of seconds; silence means it stopped. */
    if (s_have && now - s_recv_ms > 12000 && s_state != ST_OFFLINE) {
        s_state = ST_OFFLINE;
        s_base_elapsed = 0;
        s_recv_ms = now;
        s_have = false;
        paint();
    }

    if (now - s_last_draw_ms < 50) return;
    s_last_draw_ms = now;

    char el[24] = "";
    int  st = s_state;

    if (st == ST_OFFLINE) {
        lv_label_set_text(s_elapsed, "");
        lv_obj_set_style_bg_opa(s_dot, LV_OPA_40, 0);
        return;
    }

    int secs = s_base_elapsed + (int)((now - s_recv_ms) / 1000);
    fmt_elapsed(secs, el, sizeof(el));
    if (strcmp(lv_label_get_text(s_elapsed), el) != 0) lv_label_set_text(s_elapsed, el);

    /* Breathing dot while busy, hard blink when blocked on a person. */
    float phase = (float)(now % 1200) / 1200.0f;
    int   opa;
    if (st == ST_NEEDS) {
        opa = (now % 700) < 350 ? LV_OPA_COVER : LV_OPA_30;
    } else if (st == ST_WORKING) {
        float s = 0.5f + 0.5f * sinf(phase * 6.2831853f);
        opa = (int)(LV_OPA_30 + s * (LV_OPA_COVER - LV_OPA_30));
    } else {
        opa = LV_OPA_COVER;
    }
    lv_obj_set_style_bg_opa(s_dot, (lv_opa_t)opa, 0);
}

void ui_start(void)
{
    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, lv_color_hex(PAPER), 0);
    lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

    s_title = lv_label_create(scr);
    lv_label_set_text(s_title, "");
    lv_obj_set_style_text_font(s_title, &ui_26, 0);
    lv_obj_set_style_text_color(s_title, lv_color_hex(MUTED), 0);
    lv_obj_set_width(s_title, 430);
    lv_obj_set_style_text_align(s_title, LV_TEXT_ALIGN_CENTER, 0);
    lv_label_set_long_mode(s_title, LV_LABEL_LONG_DOT);
    lv_obj_align(s_title, LV_ALIGN_TOP_MID, 0, 46);

    s_dot = lv_obj_create(scr);
    lv_obj_remove_style_all(s_dot);
    lv_obj_set_size(s_dot, 16, 16);
    lv_obj_set_style_radius(s_dot, 8, 0);
    lv_obj_set_style_bg_color(s_dot, lv_color_hex(MUTED), 0);
    lv_obj_set_style_bg_opa(s_dot, LV_OPA_COVER, 0);
    lv_obj_align(s_dot, LV_ALIGN_CENTER, 0, -84);
    lv_obj_clear_flag(s_dot, LV_OBJ_FLAG_SCROLLABLE);

    s_word = lv_label_create(scr);
    lv_label_set_text(s_word, "offline");
    lv_obj_set_style_text_font(s_word, &ui_72, 0);
    lv_obj_set_style_text_color(s_word, lv_color_hex(MUTED), 0);
    lv_obj_align(s_word, LV_ALIGN_CENTER, 0, 6);

    s_elapsed = lv_label_create(scr);
    lv_label_set_text(s_elapsed, "");
    lv_obj_set_style_text_font(s_elapsed, &ui_26, 0);
    lv_obj_set_style_text_color(s_elapsed, lv_color_hex(MUTED), 0);
    lv_obj_align(s_elapsed, LV_ALIGN_CENTER, 0, 92);

    /* Until the first POST arrives. */
    s_boot = lv_label_create(scr);
    lv_label_set_text(s_boot, "waiting for the bridge");
    lv_obj_set_style_text_font(s_boot, &ui_26, 0);
    lv_obj_set_style_text_color(s_boot, lv_color_hex(MUTED), 0);
    lv_obj_align(s_boot, LV_ALIGN_BOTTOM_MID, 0, -46);

    lv_timer_create(tick_cb, 50, NULL);
    paint();
}

void ui_status(const char *line1, const char *line2)
{
    lv_label_set_text(s_title, line1);
    lv_label_set_text(s_boot, line2);
}

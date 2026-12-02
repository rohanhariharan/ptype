/*
 * ui.c — the idle dashboard.
 *
 * Clock and date from the network, a stopwatch that counts since boot and
 * never pauses (it keeps counting under the call overlay), the last answer,
 * and where to find this panel on the network.
 */
#include "ui.h"

#include <stdio.h>
#include <string.h>
#include <time.h>

#include "bsp/esp-bsp.h"
#include "esp_timer.h"
#include "lvgl.h"
#include "wifi.h"

#define PAPER  0x12151C
#define INK    0xE8EAEF
#define MUTED  0x8A93A3
#define CREAM  0xF3E7D3

extern const lv_font_t ui_26;
extern const lv_font_t ui_72;

static lv_obj_t *s_time;
static lv_obj_t *s_date;
static lv_obj_t *s_up;
static lv_obj_t *s_up_caption;
static lv_obj_t *s_last;
static lv_obj_t *s_net;

static char s_last_text[64];

static void tick_cb(lv_timer_t *t)
{
    (void)t;

    /* Uptime stopwatch: monotonic since power-on, never reset by UI changes. */
    int64_t secs = esp_timer_get_time() / 1000000;
    char buf[24];
    snprintf(buf, sizeof(buf), "%02d:%02d:%02d",
             (int)(secs / 3600), (int)((secs / 60) % 60), (int)(secs % 60));
    if (strcmp(lv_label_get_text(s_up), buf) != 0) lv_label_set_text(s_up, buf);

    time_t now = time(NULL);
    if (now > 1700000000) {
        struct tm tm;
        localtime_r(&now, &tm);
        char tb[16], db[24];
        strftime(tb, sizeof(tb), "%I:%M", &tm);
        if (tb[0] == '0') memmove(tb, tb + 1, strlen(tb));
        strftime(db, sizeof(db), "%a %b %d", &tm);
        if (strcmp(lv_label_get_text(s_time), tb) != 0) lv_label_set_text(s_time, tb);
        if (strcmp(lv_label_get_text(s_date), db) != 0) lv_label_set_text(s_date, db);
    }

    char ip[20] = "";
    if (wifi_ip(ip, sizeof(ip))) {
        char net[64];
        snprintf(net, sizeof(net), "getrohan.local  ·  %s  ·  %s", wifi_ssid(), ip);
        if (strcmp(lv_label_get_text(s_net), net) != 0) lv_label_set_text(s_net, net);
    }
}

void ui_start(void)
{
    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, lv_color_hex(PAPER), 0);
    lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

    s_time = lv_label_create(scr);
    lv_label_set_text(s_time, "--:--");
    lv_obj_set_style_text_font(s_time, &ui_72, 0);
    lv_obj_set_style_text_color(s_time, lv_color_hex(INK), 0);
    lv_obj_align(s_time, LV_ALIGN_TOP_MID, 0, 22);

    s_date = lv_label_create(scr);
    lv_label_set_text(s_date, "");
    lv_obj_set_style_text_font(s_date, &ui_26, 0);
    lv_obj_set_style_text_color(s_date, lv_color_hex(MUTED), 0);
    lv_obj_align(s_date, LV_ALIGN_TOP_MID, 0, 104);

    s_up = lv_label_create(scr);
    lv_label_set_text(s_up, "00:00:00");
    lv_obj_set_style_text_font(s_up, &ui_72, 0);
    lv_obj_set_style_text_color(s_up, lv_color_hex(CREAM), 0);
    lv_obj_align(s_up, LV_ALIGN_TOP_MID, 0, 190);

    s_up_caption = lv_label_create(scr);
    lv_label_set_text(s_up_caption, "uptime");
    lv_obj_set_style_text_font(s_up_caption, &ui_26, 0);
    lv_obj_set_style_text_color(s_up_caption, lv_color_hex(MUTED), 0);
    lv_obj_align(s_up_caption, LV_ALIGN_TOP_MID, 0, 272);

    s_last = lv_label_create(scr);
    lv_label_set_text(s_last, "");
    lv_obj_set_style_text_font(s_last, &ui_26, 0);
    lv_obj_set_style_text_color(s_last, lv_color_hex(CREAM), 0);
    lv_obj_set_width(s_last, 440);
    lv_obj_set_style_text_align(s_last, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_align(s_last, LV_ALIGN_BOTTOM_MID, 0, -92);

    s_net = lv_label_create(scr);
    lv_label_set_text(s_net, "getrohan.local");
    lv_obj_set_style_text_font(s_net, &ui_26, 0);
    lv_obj_set_style_text_color(s_net, lv_color_hex(MUTED), 0);
    lv_obj_align(s_net, LV_ALIGN_BOTTOM_MID, 0, -40);

    lv_timer_create(tick_cb, 250, NULL);
    tick_cb(NULL);
}

void ui_note_answer(const char *answer)
{
    if (!answer) return;
    strncpy(s_last_text, answer, sizeof(s_last_text) - 1);
    s_last_text[sizeof(s_last_text) - 1] = 0;

    time_t now = time(NULL);
    char buf[80];
    if (now > 1700000000) {
        struct tm tm;
        localtime_r(&now, &tm);
        char hm[8];
        strftime(hm, sizeof(hm), "%I:%M", &tm);
        if (hm[0] == '0') memmove(hm, hm + 1, strlen(hm));
        snprintf(buf, sizeof(buf), "%s  ·  %s", s_last_text, hm);
    } else {
        snprintf(buf, sizeof(buf), "%s", s_last_text);
    }

    bsp_display_lock(200);
    lv_label_set_text(s_last, buf);
    bsp_display_unlock();
}

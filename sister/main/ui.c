/*
 * ui.c — a face and a speech bubble.
 *
 * Big cream eyes and a mouth on near-black. While the button is held the eyes
 * go wide and the bubble fills with words as they are recognised; while the
 * reply is playing the mouth moves.
 */
#include "ui.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

#include "bsp/esp-bsp.h"
#include "esp_timer.h"
#include "lvgl.h"

#define PAPER  0x12151C
#define CREAM  0xF3E7D3
#define INK    0x1A1D24
#define BLUSH  0xE39A9A

extern const lv_font_t ui_26;

static lv_obj_t *s_tail;
static lv_obj_t *s_bubble;
static lv_obj_t *s_text;

static char    s_full[600];
static int     s_reveal = -1;
static int64_t s_next_reveal;
static lv_obj_t *s_eye_l;
static lv_obj_t *s_eye_r;
static lv_obj_t *s_mouth;
static lv_obj_t *s_cheek_l;
static lv_obj_t *s_cheek_r;

static volatile bool s_speaking;
static volatile bool s_listening;
static int64_t       s_next_blink;
static int64_t       s_blink_until;

#define EYE_W      84
#define EYE_H      84
#define EYE_Y      196
#define MOUTH_W    176
#define MOUTH_H    28
#define MOUTH_Y    322

static void place_face(void)
{
    int wide = s_listening ? 1 : 0;
    lv_obj_set_size(s_eye_l, EYE_W + wide * 6, EYE_H + wide * 8);
    lv_obj_set_size(s_eye_r, EYE_W + wide * 6, EYE_H + wide * 8);
    lv_obj_set_pos(s_eye_l, 118 - wide * 3, EYE_Y - wide * 4);
    lv_obj_set_pos(s_eye_r, 278 - wide * 3, EYE_Y - wide * 4);
}

static void bubble_show(bool show)
{
    if (show) {
        lv_obj_clear_flag(s_bubble, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(s_tail, LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_add_flag(s_bubble, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(s_tail, LV_OBJ_FLAG_HIDDEN);
    }
}

static void scroll_to_end(bool animate)
{
    lv_obj_update_layout(s_bubble);
    lv_obj_scroll_to_y(s_bubble, LV_COORD_MAX, animate ? LV_ANIM_ON : LV_ANIM_OFF);
}

static void set_text(const char *text)
{
    lv_label_set_text(s_text, text ? text : "");
    bubble_show(text && text[0]);
    scroll_to_end(false);
}

void ui_partial(const char *text)
{
    bsp_display_lock(200);
    s_reveal = -1;
    s_listening = true;
    place_face();
    set_text(text);
    bsp_display_unlock();
}

void ui_thinking(void)
{
    bsp_display_lock(200);
    s_reveal = -1;
    s_listening = false;
    place_face();
    set_text("...");
    bsp_display_unlock();
}

void ui_reply(const char *text)
{
    bsp_display_lock(200);
    s_listening = false;
    place_face();
    strncpy(s_full, text ? text : "", sizeof(s_full) - 1);
    s_full[sizeof(s_full) - 1] = 0;
    s_reveal = 0;
    s_next_reveal = 0;
    lv_label_set_text(s_text, "");
    bubble_show(s_full[0] != 0);
    bsp_display_unlock();
}

void ui_speaking(bool on) { s_speaking = on; }

void ui_idle(void)
{
    bsp_display_lock(200);
    s_listening = false;
    place_face();
    bubble_show(false);
    bsp_display_unlock();
}

void ui_status(const char *line)
{
    bsp_display_lock(200);
    s_reveal = -1;
    set_text(line);
    bsp_display_unlock();
}

static void tick_cb(lv_timer_t *t)
{
    (void)t;
    int64_t now = esp_timer_get_time() / 1000;

    /* Blink now and then. */
    if (now >= s_next_blink && now >= s_blink_until) {
        s_blink_until = now + 110;
        s_next_blink  = now + 3200 + (now % 2600);
    }
    bool closed = now < s_blink_until;
    int  h = closed ? 12 : (s_listening ? EYE_H + 8 : EYE_H);
    lv_obj_set_height(s_eye_l, h);
    lv_obj_set_height(s_eye_r, h);

    /* Reply reveals a word at a time, scrolling as it grows. */
    if (s_reveal >= 0 && now >= s_next_reveal) {
        int len = (int)strlen(s_full);
        if (s_reveal < len) {
            int i = s_reveal;
            while (i < len && s_full[i] != ' ') i++;
            if (i < len) i++;
            s_reveal = i;
            char tmp[600];
            memcpy(tmp, s_full, (size_t)i);
            tmp[i] = 0;
            lv_label_set_text(s_text, tmp);
            scroll_to_end(true);
            s_next_reveal = now + 120;
        } else {
            s_reveal = -1;
        }
    }

    /* Mouth: moves only while the reply is playing. */
    int mh = MOUTH_H;
    if (s_speaking) {
        float ph = (float)(now % 260) / 260.0f;
        mh = MOUTH_H + (int)(34.0f * (0.5f + 0.5f * sinf(ph * 6.2831853f)));
    }
    lv_obj_set_height(s_mouth, mh);
}

void ui_start(void)
{
    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, lv_color_hex(PAPER), 0);
    lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

    /* Tail first, so the bubble covers its top half. */
    s_tail = lv_obj_create(scr);
    lv_obj_remove_style_all(s_tail);
    lv_obj_set_size(s_tail, 30, 30);
    lv_obj_set_style_bg_color(s_tail, lv_color_hex(CREAM), 0);
    lv_obj_set_style_bg_opa(s_tail, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(s_tail, 6, 0);
    lv_obj_set_style_transform_rotation(s_tail, 450, 0);
    lv_obj_set_pos(s_tail, 225, 122);
    lv_obj_clear_flag(s_tail, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(s_tail, LV_OBJ_FLAG_HIDDEN);

    s_bubble = lv_obj_create(scr);
    lv_obj_remove_style_all(s_bubble);
    lv_obj_set_pos(s_bubble, 36, 14);
    lv_obj_set_size(s_bubble, 408, 124);
    lv_obj_set_style_bg_color(s_bubble, lv_color_hex(CREAM), 0);
    lv_obj_set_style_bg_opa(s_bubble, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(s_bubble, 24, 0);
    lv_obj_set_style_pad_all(s_bubble, 12, 0);
    lv_obj_set_style_border_width(s_bubble, 0, 0);
    lv_obj_set_scrollbar_mode(s_bubble, LV_SCROLLBAR_MODE_OFF);
    lv_obj_clear_flag(s_bubble, LV_OBJ_FLAG_SCROLL_ELASTIC);
    lv_obj_add_flag(s_bubble, LV_OBJ_FLAG_HIDDEN);

    s_text = lv_label_create(s_bubble);
    lv_obj_set_width(s_text, LV_PCT(100));
    lv_obj_set_style_text_font(s_text, &ui_26, 0);
    lv_obj_set_style_text_color(s_text, lv_color_hex(INK), 0);
    lv_obj_set_style_text_align(s_text, LV_TEXT_ALIGN_LEFT, 0);
    lv_label_set_long_mode(s_text, LV_LABEL_LONG_WRAP);
    lv_label_set_text(s_text, "");

    /* Cheeks */
    s_cheek_l = lv_obj_create(scr);
    lv_obj_remove_style_all(s_cheek_l);
    lv_obj_set_size(s_cheek_l, 46, 46);
    lv_obj_set_style_radius(s_cheek_l, 23, 0);
    lv_obj_set_style_bg_color(s_cheek_l, lv_color_hex(BLUSH), 0);
    lv_obj_set_style_bg_opa(s_cheek_l, LV_OPA_30, 0);
    lv_obj_set_pos(s_cheek_l, 84, 286);
    lv_obj_clear_flag(s_cheek_l, LV_OBJ_FLAG_SCROLLABLE);

    s_cheek_r = lv_obj_create(scr);
    lv_obj_remove_style_all(s_cheek_r);
    lv_obj_set_size(s_cheek_r, 46, 46);
    lv_obj_set_style_radius(s_cheek_r, 23, 0);
    lv_obj_set_style_bg_color(s_cheek_r, lv_color_hex(BLUSH), 0);
    lv_obj_set_style_bg_opa(s_cheek_r, LV_OPA_30, 0);
    lv_obj_set_pos(s_cheek_r, 350, 286);
    lv_obj_clear_flag(s_cheek_r, LV_OBJ_FLAG_SCROLLABLE);

    s_eye_l = lv_obj_create(scr);
    lv_obj_remove_style_all(s_eye_l);
    lv_obj_set_style_radius(s_eye_l, 42, 0);
    lv_obj_set_style_bg_color(s_eye_l, lv_color_hex(CREAM), 0);
    lv_obj_set_style_bg_opa(s_eye_l, LV_OPA_COVER, 0);
    lv_obj_clear_flag(s_eye_l, LV_OBJ_FLAG_SCROLLABLE);

    s_eye_r = lv_obj_create(scr);
    lv_obj_remove_style_all(s_eye_r);
    lv_obj_set_style_radius(s_eye_r, 42, 0);
    lv_obj_set_style_bg_color(s_eye_r, lv_color_hex(CREAM), 0);
    lv_obj_set_style_bg_opa(s_eye_r, LV_OPA_COVER, 0);
    lv_obj_clear_flag(s_eye_r, LV_OBJ_FLAG_SCROLLABLE);

    s_mouth = lv_obj_create(scr);
    lv_obj_remove_style_all(s_mouth);
    lv_obj_set_pos(s_mouth, 152, MOUTH_Y);
    lv_obj_set_size(s_mouth, MOUTH_W, MOUTH_H);
    lv_obj_set_style_radius(s_mouth, 14, 0);
    lv_obj_set_style_bg_color(s_mouth, lv_color_hex(CREAM), 0);
    lv_obj_set_style_bg_opa(s_mouth, LV_OPA_COVER, 0);
    lv_obj_clear_flag(s_mouth, LV_OBJ_FLAG_SCROLLABLE);

    place_face();
    lv_timer_create(tick_cb, 40, NULL);
}

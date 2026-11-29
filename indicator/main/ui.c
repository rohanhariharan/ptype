/*
 * ui.c — the indicator face.
 *
 * Normal mode: one word in Inter, an icon above it that changes with the
 * action. Question mode: the question text, its choices, and the one under the
 * BOOT button highlighted.
 */
#include "ui.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

#include "bsp/esp-bsp.h"
#include "esp_err.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define PAPER  0x12151C
#define INK    0xE8EAEF
#define MUTED  0x8A93A3
#define AMBER  0xFFB03D
#define EMBER  0xFF6A3D
#define MINT   0x7EE0A6
#define RED    0xFF5A5A

#define MAX_OPTIONS 6

extern const lv_font_t ui_26;
extern const lv_font_t ui_72;
extern const lv_font_t icons_96;

enum { ST_OFFLINE, ST_IDLE, ST_WORKING, ST_NEEDS, ST_ERROR, ST_COUNT };

static const char *WORDS[ST_COUNT]   = { "offline", "idle", "working", "needs you", "error" };
static const uint32_t COLORS[ST_COUNT] = { MUTED, MINT, AMBER, EMBER, RED };

static lv_obj_t *s_title;
static lv_obj_t *s_word;
static lv_obj_t *s_icon;
static lv_obj_t *s_elapsed;
static lv_obj_t *s_boot;

static lv_obj_t *s_question;
static lv_obj_t *s_option[MAX_OPTIONS];
static lv_obj_t *s_hint;

static int      s_state = ST_OFFLINE;
static int      s_base_elapsed;
static int64_t  s_recv_ms;
static bool     s_have;
static char     s_title_text[96];
static char     s_icon_name[24];
static int64_t  s_last_draw_ms;

/* Question state, written from the http task and read from the button task. */
typedef struct {
    bool active;
    char form_id[48];
    char field[40];
    char session_id[48];
    char cb[160];
    bool multi;
    char question[192];
    int  n;
    char label[MAX_OPTIONS][64];
    char value[MAX_OPTIONS][64];
    int  selected;
} question_t;

static question_t s_q;

static void fmt_elapsed(int secs, char *buf, size_t n)
{
    if (secs < 0) secs = 0;
    if (secs < 60)        snprintf(buf, n, "%ds", secs);
    else if (secs < 3600) snprintf(buf, n, "%dm %02ds", secs / 60, secs % 60);
    else                  snprintf(buf, n, "%dh %02dm", secs / 3600, (secs % 3600) / 60);
}

static uint32_t icon_code(const char *name, int st)
{
    if (name) {
        if (!strcmp(name, "question")) return 0xF059;
        if (!strcmp(name, "hardhat"))  return 0xF807;
        if (!strcmp(name, "terminal")) return 0xF120;
        if (!strcmp(name, "book"))     return 0xF518;
        if (!strcmp(name, "search"))   return 0xF002;
        if (!strcmp(name, "pen"))      return 0xF304;
        if (!strcmp(name, "globe"))    return 0xF0AC;
        if (!strcmp(name, "brain"))    return 0xF5DC;
        if (!strcmp(name, "list"))     return 0xF0AE;
        if (!strcmp(name, "moon"))     return 0xF186;
        if (!strcmp(name, "warning"))  return 0xF071;
        if (!strcmp(name, "plug"))     return 0xF1E6;
        if (!strcmp(name, "check"))    return 0xF058;
    }
    switch (st) {
    case ST_NEEDS:   return 0xF059;
    case ST_WORKING: return 0xF807;
    case ST_ERROR:   return 0xF071;
    case ST_OFFLINE: return 0xF1E6;
    default:         return 0xF186;
    }
}

static void set_glyph(uint32_t cp)
{
    char b[5];
    b[0] = (char)(0xE0 | (cp >> 12));
    b[1] = (char)(0x80 | ((cp >> 6) & 0x3F));
    b[2] = (char)(0x80 | (cp & 0x3F));
    b[3] = 0;
    if (strcmp(lv_label_get_text(s_icon), b) != 0) lv_label_set_text(s_icon, b);
}

static void paint(void)
{
    int st = s_state;
    lv_label_set_text(s_word, WORDS[st]);
    lv_obj_set_style_text_color(s_word, lv_color_hex(COLORS[st]), 0);
    lv_obj_set_style_text_color(s_icon, lv_color_hex(COLORS[st]), 0);
    set_glyph(icon_code(s_icon_name, st));
    lv_label_set_text(s_title, s_title_text);
}

static void show_normal(bool normal)
{
    if (normal) {
        lv_obj_clear_flag(s_title, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(s_icon, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(s_word, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(s_elapsed, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(s_question, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(s_hint, LV_OBJ_FLAG_HIDDEN);
        for (int i = 0; i < MAX_OPTIONS; i++) lv_obj_add_flag(s_option[i], LV_OBJ_FLAG_HIDDEN);
    } else {
        lv_obj_add_flag(s_title, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(s_icon, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(s_word, LV_OBJ_FLAG_HIDDEN);
        lv_obj_add_flag(s_elapsed, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(s_question, LV_OBJ_FLAG_HIDDEN);
        lv_obj_clear_flag(s_hint, LV_OBJ_FLAG_HIDDEN);
    }
}

static void paint_options(void)
{
    for (int i = 0; i < s_q.n; i++) {
        bool sel = (i == s_q.selected);
        char buf[80];
        snprintf(buf, sizeof(buf), "%s%s", sel ? "> " : "  ", s_q.label[i]);
        lv_label_set_text(s_option[i], buf);
        lv_obj_set_style_text_color(s_option[i], lv_color_hex(sel ? EMBER : MUTED), 0);
        lv_obj_set_style_bg_opa(s_option[i], sel ? LV_OPA_20 : LV_OPA_TRANSP, 0);
        lv_obj_set_style_bg_color(s_option[i], lv_color_hex(EMBER), 0);
        lv_obj_clear_flag(s_option[i], LV_OBJ_FLAG_HIDDEN);
    }
    for (int i = s_q.n; i < MAX_OPTIONS; i++) lv_obj_add_flag(s_option[i], LV_OBJ_FLAG_HIDDEN);
}

/* --------------------------------------------------------------- question UI */

void ui_question(const char *question,
                 const char *labels[], const char *values[], int n,
                 const char *form_id, const char *field,
                 const char *session_id, const char *cb, bool multi)
{
    bool same = s_q.active && form_id && strcmp(s_q.form_id, form_id) == 0;

    if (!same) {
        memset(&s_q, 0, sizeof(s_q));
        s_q.active = true;
        s_q.n = n > MAX_OPTIONS ? MAX_OPTIONS : n;
        strncpy(s_q.form_id, form_id ? form_id : "", sizeof(s_q.form_id) - 1);
        strncpy(s_q.field, field ? field : "", sizeof(s_q.field) - 1);
        strncpy(s_q.session_id, session_id ? session_id : "", sizeof(s_q.session_id) - 1);
        strncpy(s_q.cb, cb ? cb : "", sizeof(s_q.cb) - 1);
        s_q.multi = multi;
        s_q.selected = 0;
        strncpy(s_q.question, question ? question : "", sizeof(s_q.question) - 1);
        for (int i = 0; i < s_q.n; i++) {
            strncpy(s_q.label[i], labels[i] ? labels[i] : "", sizeof(s_q.label[i]) - 1);
            strncpy(s_q.value[i], values[i] ? values[i] : "", sizeof(s_q.value[i]) - 1);
        }
        lv_label_set_text(s_question, s_q.question);
        show_normal(false);
    }

    s_have    = true;
    s_recv_ms = esp_timer_get_time() / 1000;
    s_state   = ST_NEEDS;
    paint_options();
}

void ui_question_next(void)
{
    if (!s_q.active || s_q.n <= 0) return;
    s_q.selected = (s_q.selected + 1) % s_q.n;
    paint_options();
}

static void answer_task(void *arg)
{
    (void)arg;
    char body[512];
    snprintf(body, sizeof(body),
             "{\"form_id\":\"%s\",\"session_id\":\"%s\",\"field\":\"%s\","
             "\"value\":\"%s\",\"multi\":%s}",
             s_q.form_id, s_q.session_id, s_q.field, s_q.value[s_q.selected],
             s_q.multi ? "true" : "false");

    esp_http_client_config_t cfg = {
        .url        = s_q.cb,
        .method     = HTTP_METHOD_POST,
        .timeout_ms = 5000,
    };
    esp_http_client_handle_t c = esp_http_client_init(&cfg);
    if (!c) { vTaskDelete(NULL); return; }

    esp_http_client_set_header(c, "Content-Type", "application/json");
    esp_http_client_set_post_field(c, body, (int)strlen(body));
    esp_err_t err = esp_http_client_perform(c);
    ESP_LOGI("ui", "answer '%s' -> %s", s_q.value[s_q.selected], esp_err_to_name(err));
    esp_http_client_cleanup(c);

    bsp_display_lock(500);
    lv_label_set_text(s_hint, err == ESP_OK ? "sent" : "could not send");
    bsp_display_unlock();

    vTaskDelete(NULL);
}

void ui_question_confirm(void)
{
    if (!s_q.active || s_q.n <= 0) return;
    lv_label_set_text(s_hint, "sending");
    xTaskCreate(answer_task, "answer", 6144, NULL, 5, NULL);
}

void ui_answer_done(bool ok)
{
    lv_label_set_text(s_hint, ok ? "sent" : "could not send");
}

/* ---------------------------------------------------------------- normal tick */

void ui_agent(const char *state, const char *title, int elapsed_s, const char *icon)
{
    if (s_q.active) {
        s_q.active = false;
        show_normal(true);
    }

    s_have         = true;
    s_recv_ms      = esp_timer_get_time() / 1000;
    s_base_elapsed = elapsed_s;

    if (!state) state = "idle";
    if (strcmp(state, "working") == 0)      s_state = ST_WORKING;
    else if (strcmp(state, "needs") == 0)   s_state = ST_NEEDS;
    else if (strcmp(state, "error") == 0)   s_state = ST_ERROR;
    else                                    s_state = ST_IDLE;

    strncpy(s_title_text, title ? title : "", sizeof(s_title_text) - 1);
    s_title_text[sizeof(s_title_text) - 1] = 0;
    strncpy(s_icon_name, icon ? icon : "", sizeof(s_icon_name) - 1);
    s_icon_name[sizeof(s_icon_name) - 1] = 0;

    lv_obj_add_flag(s_boot, LV_OBJ_FLAG_HIDDEN);
    paint();
}

static void tick_cb(lv_timer_t *t)
{
    (void)t;
    int64_t now = esp_timer_get_time() / 1000;

    if (s_have && now - s_recv_ms > 12000 && s_state != ST_OFFLINE && !s_q.active) {
        s_state = ST_OFFLINE;
        s_base_elapsed = 0;
        s_recv_ms = now;
        s_have = false;
        paint();
    }

    if (now - s_last_draw_ms < 50) return;
    s_last_draw_ms = now;

    if (s_q.active) {
        lv_obj_set_style_text_opa(s_icon, LV_OPA_COVER, 0);
        return;
    }

    char el[24] = "";
    int  st = s_state;

    if (st == ST_OFFLINE) {
        lv_label_set_text(s_elapsed, "");
        lv_obj_set_style_text_opa(s_icon, LV_OPA_40, 0);
        return;
    }

    int secs = s_base_elapsed + (int)((now - s_recv_ms) / 1000);
    fmt_elapsed(secs, el, sizeof(el));
    if (strcmp(lv_label_get_text(s_elapsed), el) != 0) lv_label_set_text(s_elapsed, el);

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
    lv_obj_set_style_text_opa(s_icon, (lv_opa_t)opa, 0);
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
    lv_obj_align(s_title, LV_ALIGN_TOP_MID, 0, 34);

    s_icon = lv_label_create(scr);
    lv_obj_set_style_text_font(s_icon, &icons_96, 0);
    lv_obj_set_style_text_color(s_icon, lv_color_hex(MUTED), 0);
    set_glyph(0xF1E6);
    lv_obj_align(s_icon, LV_ALIGN_CENTER, 0, -92);

    s_word = lv_label_create(scr);
    lv_label_set_text(s_word, "offline");
    lv_obj_set_style_text_font(s_word, &ui_72, 0);
    lv_obj_set_style_text_color(s_word, lv_color_hex(MUTED), 0);
    lv_obj_align(s_word, LV_ALIGN_CENTER, 0, 12);

    s_elapsed = lv_label_create(scr);
    lv_label_set_text(s_elapsed, "");
    lv_obj_set_style_text_font(s_elapsed, &ui_26, 0);
    lv_obj_set_style_text_color(s_elapsed, lv_color_hex(MUTED), 0);
    lv_obj_align(s_elapsed, LV_ALIGN_CENTER, 0, 96);

    /* Question view */
    s_question = lv_label_create(scr);
    lv_label_set_text(s_question, "");
    lv_obj_set_style_text_font(s_question, &ui_26, 0);
    lv_obj_set_style_text_color(s_question, lv_color_hex(INK), 0);
    lv_obj_set_width(s_question, 430);
    lv_obj_set_style_text_align(s_question, LV_TEXT_ALIGN_CENTER, 0);
    lv_label_set_long_mode(s_question, LV_LABEL_LONG_WRAP);
    lv_obj_align(s_question, LV_ALIGN_TOP_MID, 0, 40);
    lv_obj_add_flag(s_question, LV_OBJ_FLAG_HIDDEN);

    for (int i = 0; i < MAX_OPTIONS; i++) {
        s_option[i] = lv_label_create(scr);
        lv_label_set_text(s_option[i], "");
        lv_obj_set_style_text_font(s_option[i], &ui_26, 0);
        lv_obj_set_style_text_color(s_option[i], lv_color_hex(MUTED), 0);
        lv_obj_set_width(s_option[i], 430);
        lv_obj_set_style_text_align(s_option[i], LV_TEXT_ALIGN_LEFT, 0);
        lv_obj_set_style_pad_hor(s_option[i], 10, 0);
        lv_obj_set_style_pad_ver(s_option[i], 4, 0);
        lv_obj_set_style_radius(s_option[i], 8, 0);
        lv_obj_align(s_option[i], LV_ALIGN_TOP_MID, 0, 168 + i * 46);
        lv_obj_add_flag(s_option[i], LV_OBJ_FLAG_HIDDEN);
    }

    s_hint = lv_label_create(scr);
    lv_label_set_text(s_hint, "tap BOOT to move, hold to send");
    lv_obj_set_style_text_font(s_hint, &ui_26, 0);
    lv_obj_set_style_text_color(s_hint, lv_color_hex(MUTED), 0);
    lv_obj_align(s_hint, LV_ALIGN_BOTTOM_MID, 0, -28);
    lv_obj_add_flag(s_hint, LV_OBJ_FLAG_HIDDEN);

    s_boot = lv_label_create(scr);
    lv_label_set_text(s_boot, "waiting for the bridge");
    lv_obj_set_style_text_font(s_boot, &ui_26, 0);
    lv_obj_set_style_text_color(s_boot, lv_color_hex(MUTED), 0);
    lv_obj_align(s_boot, LV_ALIGN_BOTTOM_MID, 0, -28);

    lv_timer_create(tick_cb, 50, NULL);
    paint();
}

void ui_status(const char *line1, const char *line2)
{
    lv_label_set_text(s_title, line1);
    lv_label_set_text(s_boot, line2);
}

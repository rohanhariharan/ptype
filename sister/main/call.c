/*
 * call.c — getrohan.local.
 *
 * A page on the LAN with one big button. Pressing it rings this board: the
 * doorbell plays and three answers appear on the touchscreen. Tapping one sends
 * the choice back to the page (which chimes) and plays a chime here.
 */
#include "call.h"

#include <stdio.h>
#include <string.h>

#include "audio.h"
#include "bsp/esp-bsp.h"
#include "cJSON.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lvgl.h"
#include "ui.h"

extern const lv_font_t ui_26;

extern const uint8_t index_html_start[] asm("_binary_index_html_start");
extern const uint8_t index_html_end[]   asm("_binary_index_html_end");

static const char *TAG = "call";

#define RING_TIMEOUT_MS 45000
#define SHOW_ANSWER_MS  1400

typedef enum { ST_IDLE, ST_RINGING, ST_ANSWERED } call_state_t;

static const char *ANSWERS[] = { "Give me 10!", "I'm coming", "Wait" };
#define N_ANSWERS 3

static volatile call_state_t s_state = ST_IDLE;
static volatile int    s_seq;
static char            s_answer[48];
static int64_t         s_ring_ms;
static int64_t         s_answered_ms;

static lv_obj_t *s_overlay;
static lv_obj_t *s_options[N_ANSWERS];

static void doorbell(void)
{
    static const int notes[] = { 880, 660 };
    audio_play_notes(notes, 2, 260, 70);
}

static void chime(void)
{
    static const int notes[] = { 1047, 1319, 1568 };
    audio_play_notes(notes, 3, 170, 40);
}

static void sound_task(void *arg)
{
    if ((intptr_t)arg == 0) doorbell();
    else                    chime();
    vTaskDelete(NULL);
}

static void overlay_show(bool show)
{
    if (show) lv_obj_clear_flag(s_overlay, LV_OBJ_FLAG_HIDDEN);
    else      lv_obj_add_flag(s_overlay, LV_OBJ_FLAG_HIDDEN);

    for (int i = 0; i < N_ANSWERS; i++) {
        lv_obj_set_style_bg_color(s_options[i], lv_color_hex(0xF3E7D3), 0);
        lv_obj_set_style_text_color(s_options[i], lv_color_hex(0x1A1D24), 0);
    }
}

static void answer_cb(lv_event_t *e)
{
    int idx = (int)(intptr_t)lv_event_get_user_data(e);
    if (idx < 0 || idx >= N_ANSWERS) return;

    strncpy(s_answer, ANSWERS[idx], sizeof(s_answer) - 1);
    s_answer[sizeof(s_answer) - 1] = 0;
    s_state       = ST_ANSWERED;
    s_seq++;
    s_answered_ms = esp_timer_get_time() / 1000;

    lv_obj_set_style_bg_color(s_options[idx], lv_color_hex(0x1A1D24), 0);
    lv_obj_set_style_text_color(s_options[idx], lv_color_hex(0xF3E7D3), 0);
    ui_note_answer(ANSWERS[idx]);

    xTaskCreate(sound_task, "chime", 3072, (void *)(intptr_t)1, 5, NULL);
}

static void ring_now(void)
{
    s_state   = ST_RINGING;
    s_ring_ms = esp_timer_get_time() / 1000;
    s_answer[0] = 0;

    bsp_display_lock(200);
    overlay_show(true);
    bsp_display_unlock();

    xTaskCreate(sound_task, "bell", 3072, (void *)(intptr_t)0, 5, NULL);
    ESP_LOGI(TAG, "ring");
}

static void call_tick(lv_timer_t *t)
{
    (void)t;
    int64_t now = esp_timer_get_time() / 1000;

    if (s_state == ST_RINGING && now - s_ring_ms > RING_TIMEOUT_MS) {
        s_state = ST_IDLE;
        overlay_show(false);
    } else if (s_state == ST_ANSWERED && now - s_answered_ms > SHOW_ANSWER_MS) {
        overlay_show(false);
    }
}

static esp_err_t root_get(httpd_req_t *req)
{
    httpd_resp_set_type(req, "text/html");
    return httpd_resp_send(req, (const char *)index_html_start,
                           (ssize_t)(index_html_end - index_html_start));
}

static esp_err_t ring_post(httpd_req_t *req)
{
    ring_now();
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, "{\"ok\":true}", HTTPD_RESP_USE_STRLEN);
}

static esp_err_t state_get(httpd_req_t *req)
{
    const char *state = s_state == ST_RINGING ? "ringing"
                      : s_state == ST_ANSWERED ? "answered" : "idle";
    char buf[160];
    snprintf(buf, sizeof(buf), "{\"state\":\"%s\",\"answer\":\"%s\",\"seq\":%d}",
             state, s_answer, s_seq);
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, buf, HTTPD_RESP_USE_STRLEN);
}

static lv_obj_t *pill(lv_obj_t *parent, int x, int y, int w, int h, int radius,
                      uint32_t color)
{
    lv_obj_t *o = lv_obj_create(parent);
    lv_obj_remove_style_all(o);
    lv_obj_set_pos(o, x, y);
    lv_obj_set_size(o, w, h);
    lv_obj_set_style_bg_color(o, lv_color_hex(color), 0);
    lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(o, radius, 0);
    lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(o, LV_OBJ_FLAG_CLICKABLE);
    return o;
}

static void overlay_build(lv_obj_t *scr)
{
    s_overlay = lv_obj_create(scr);
    lv_obj_remove_style_all(s_overlay);
    lv_obj_set_size(s_overlay, 480, 480);
    lv_obj_set_pos(s_overlay, 0, 0);
    lv_obj_set_style_bg_color(s_overlay, lv_color_hex(0x0B0D12), 0);
    lv_obj_set_style_bg_opa(s_overlay, LV_OPA_COVER, 0);
    lv_obj_clear_flag(s_overlay, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(s_overlay, LV_OBJ_FLAG_HIDDEN);

    lv_obj_t *title = lv_label_create(s_overlay);
    lv_label_set_text(title, "Someone is calling");
    lv_obj_set_style_text_font(title, &ui_26, 0);
    lv_obj_set_style_text_color(title, lv_color_hex(0xF3E7D3), 0);
    lv_obj_align(title, LV_ALIGN_TOP_MID, 0, 46);

    for (int i = 0; i < N_ANSWERS; i++) {
        lv_obj_t *b = pill(s_overlay, 30, 140 + i * 104, 420, 88, 26, 0xF3E7D3);
        lv_obj_add_event_cb(b, answer_cb, LV_EVENT_CLICKED, (void *)(intptr_t)i);
        lv_obj_t *l = lv_label_create(b);
        lv_label_set_text(l, ANSWERS[i]);
        lv_obj_set_style_text_font(l, &ui_26, 0);
        lv_obj_set_style_text_color(l, lv_color_hex(0x1A1D24), 0);
        lv_obj_center(l);
        s_options[i] = b;
    }
}

void call_start(void)
{
    bsp_display_lock(0);
    overlay_build(lv_screen_active());
    lv_timer_create(call_tick, 200, NULL);
    bsp_display_unlock();

    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.max_uri_handlers  = 6;
    cfg.uri_match_fn      = httpd_uri_match_wildcard;
    cfg.stack_size        = 6144;
    cfg.lru_purge_enable  = true;
    cfg.keep_alive_enable = false;

    httpd_handle_t srv = NULL;
    if (httpd_start(&srv, &cfg) != ESP_OK) {
        ESP_LOGE(TAG, "httpd start failed");
        return;
    }

    static const httpd_uri_t routes[] = {
        { .uri = "/",       .method = HTTP_GET,  .handler = root_get    },
        { .uri = "/ring",   .method = HTTP_POST, .handler = ring_post   },
        { .uri = "/state",  .method = HTTP_GET,  .handler = state_get   },
    };
    for (size_t i = 0; i < sizeof(routes) / sizeof(routes[0]); i++) {
        httpd_register_uri_handler(srv, &routes[i]);
    }
    ESP_LOGI(TAG, "getrohan.local ready");
}

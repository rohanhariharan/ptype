/*
 * ws.c — the link to the Mac.
 *
 * Text frames carry little JSON messages; binary frames are 48 kHz mono PCM in
 * both directions. The reply audio is collected first, then played on its own
 * task so the socket keeps breathing.
 */
#include "ws.h"

#include <string.h>

#include "audio.h"
#include "cJSON.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_websocket_client.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "ui.h"

static const char *TAG = "ws";

#define MAX_PCM (960 * 1024)      /* ~10 s at 48 kHz mono */

static esp_websocket_client_handle_t s_client;
static int16_t *s_buf;
static volatile int  s_len;

static void play_task(void *arg)
{
    (void)arg;
    ui_speaking(true);
    audio_play_mono(s_buf, s_len / 2);
    ui_speaking(false);
    vTaskDelete(NULL);
}

static void handle_json(const char *json, int len)
{
    char *tmp = malloc(len + 1);
    if (!tmp) return;
    memcpy(tmp, json, len);
    tmp[len] = 0;

    cJSON *j = cJSON_Parse(tmp);
    free(tmp);
    if (!j) return;

    const char *type = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j, "type"));
    const char *text = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j, "text"));

    if (type && strcmp(type, "partial") == 0) {
        ui_partial(text);
    } else if (type && strcmp(type, "final") == 0) {
        ui_partial(text);
    } else if (type && strcmp(type, "reply") == 0) {
        ui_reply(text);
    } else if (type && strcmp(type, "audio_start") == 0) {
        s_len = 0;
    } else if (type && strcmp(type, "audio_end") == 0) {
        if (s_len > 0) xTaskCreate(play_task, "play", 4096, NULL, 5, NULL);
    }
    cJSON_Delete(j);
}

static void ws_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    esp_websocket_event_data_t *d = data;
    switch (id) {
    case WEBSOCKET_EVENT_CONNECTED:
        ESP_LOGI(TAG, "connected");
        break;
    case WEBSOCKET_EVENT_DISCONNECTED:
        ESP_LOGW(TAG, "disconnected");
        break;
    case WEBSOCKET_EVENT_DATA:
        if (d->op_code == 0x1 && d->data_len > 0) {
            handle_json(d->data_ptr, d->data_len);
        } else if (d->op_code == 0x2 && d->data_len > 0) {
            int room = (MAX_PCM - s_len) / 2 * 2;
            int n = d->data_len < room ? d->data_len : room;
            if (n > 0) {
                memcpy((uint8_t *)s_buf + s_len, d->data_ptr, n);
                s_len += n;
            }
        }
        break;
    default:
        break;
    }
}

bool ws_start(const char *uri)
{
    s_buf = heap_caps_malloc(MAX_PCM, MALLOC_CAP_SPIRAM);
    if (!s_buf) {
        ESP_LOGE(TAG, "no PSRAM for audio");
        return false;
    }

    esp_websocket_client_config_t cfg = {
        .uri                 = uri,
        .buffer_size         = 8192,
        .task_stack          = 6144,
        .reconnect_timeout_ms = 3000,
        .network_timeout_ms  = 60000,
    };
    s_client = esp_websocket_client_init(&cfg);
    if (!s_client) return false;

    esp_websocket_register_events(s_client, WEBSOCKET_EVENT_ANY, ws_event, NULL);
    esp_websocket_client_start(s_client);
    ESP_LOGI(TAG, "connecting to %s", uri);
    return true;
}

bool ws_connected(void)
{
    return s_client && esp_websocket_client_is_connected(s_client);
}

void ws_send_start(void)
{
    static const char msg[] = "{\"type\":\"start\"}";
    if (ws_connected()) esp_websocket_client_send_text(s_client, msg, (int)strlen(msg), portMAX_DELAY);
}

void ws_send_end(void)
{
    static const char msg[] = "{\"type\":\"end\"}";
    if (ws_connected()) esp_websocket_client_send_text(s_client, msg, (int)strlen(msg), portMAX_DELAY);
}

void ws_send_pcm(const int16_t *pcm, int samples)
{
    if (!ws_connected()) return;
    esp_websocket_client_send_bin(s_client, (const char *)pcm, samples * 2, portMAX_DELAY);
}

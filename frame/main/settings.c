#include "settings.h"

#include <string.h>

#include "esp_log.h"
#include "nvs.h"

static const char *TAG = "settings";
static frame_settings_t s_cfg;

static void clamp(frame_settings_t *s)
{
    if (s->interval_s < 5)    s->interval_s = 5;
    if (s->interval_s > 3600) s->interval_s = 3600;
    if (s->clock_size < 0 || s->clock_size > 2) s->clock_size = 1;
    if (s->clock_corner < 0 || s->clock_corner > 4) s->clock_corner = 3;
    if (s->clock_style < 0 || s->clock_style > 1) s->clock_style = 1;
    if (s->tz_offset_min < -840 || s->tz_offset_min > 840) s->tz_offset_min = 0;
    s->clock_color &= 0xFFFFFF;
}

void settings_defaults(frame_settings_t *s)
{
    memset(s, 0, sizeof(*s));
    s->magic          = FRAME_SETTINGS_MAGIC;
    s->version        = FRAME_SETTINGS_VER;
    s->interval_s     = 30;
    s->clock_on       = 1;
    s->clock_style    = 1;
    s->clock_24h      = 1;
    s->clock_size     = 1;
    s->clock_corner   = 3;
    s->show_date      = 1;
    s->tz_offset_min  = -300;         /* EST, UTC-5; the page can override */
    s->clock_color    = 0xE8EAEF;
}

void settings_load(void)
{
    settings_defaults(&s_cfg);

    nvs_handle_t h;
    if (nvs_open("frame", NVS_READONLY, &h) != ESP_OK) return;

    frame_settings_t tmp;
    size_t len = sizeof(tmp);
    esp_err_t err = nvs_get_blob(h, "cfg", &tmp, &len);
    nvs_close(h);

    if (err == ESP_OK && len == sizeof(tmp) &&
        tmp.magic == FRAME_SETTINGS_MAGIC && tmp.version == FRAME_SETTINGS_VER) {
        s_cfg = tmp;
        clamp(&s_cfg);
        ESP_LOGI(TAG, "loaded: interval %ds, clock %s, corner %d",
                 s_cfg.interval_s, s_cfg.clock_on ? "on" : "off", s_cfg.clock_corner);
    }
}

const frame_settings_t *settings_get(void) { return &s_cfg; }

frame_settings_t *settings_mut(void) { return &s_cfg; }

void settings_save(void)
{
    clamp(&s_cfg);
    nvs_handle_t h;
    if (nvs_open("frame", NVS_READWRITE, &h) != ESP_OK) return;
    nvs_set_blob(h, "cfg", &s_cfg, sizeof(s_cfg));
    nvs_commit(h);
    nvs_close(h);
}

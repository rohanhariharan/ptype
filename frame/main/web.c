#include "web.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "esp_heap_caps.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/inet.h"
#include "photos.h"
#include "settings.h"
#include "wifi.h"

static const char *TAG = "web";

/* Embedded page (EMBED_TXTFILES in CMakeLists). */
extern const uint8_t index_html_start[] asm("_binary_index_html_start");
extern const uint8_t index_html_end[]   asm("_binary_index_html_end");

static bool s_setup_mode;

static const char SETUP_HTML[] =
"<!doctype html><html><head><meta charset=utf-8>"
"<meta name=viewport content=\"width=device-width,initial-scale=1\">"
"<title>box-setup</title><style>"
"body{margin:0;background:#12151C;color:#E8EAEF;"
"font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}"
"main{max-width:420px;margin:0 auto;padding:44px 24px}"
"h1{font-size:22px;font-weight:600;margin:0 0 10px}"
"p{color:#8A93A3;margin:0 0 24px}"
"label{display:block;font-size:13px;color:#8A93A3;margin:18px 0 6px}"
"input{width:100%;box-sizing:border-box;background:#1B212B;border:0;"
"border-radius:8px;color:#E8EAEF;font-size:16px;padding:12px 14px;outline:none}"
"button{margin-top:24px;width:100%;background:#7EE0A6;color:#12151C;border:0;"
"border-radius:8px;font-size:16px;font-weight:600;padding:13px}"
"</style></head><body><main>"
"<h1>Connect this frame</h1>"
"<p>It is broadcasting <b>box-setup</b>. Join that network, then type your own "
"Wi-Fi here. The frame will restart and appear at box.local.</p>"
"<form method=post action=/setup>"
"<label>Network name</label><input name=ssid maxlength=32 required>"
"<label>Password</label><input name=pass type=password maxlength=64>"
"<button>Join network</button></form></main></body></html>";

/* ------------------------------------------------------------------ helpers */

static void url_decode(char *s)
{
    char *w = s;
    for (char *r = s; *r; r++) {
        if (*r == '%' && r[1] && r[2]) {
            char hex[3] = { r[1], r[2], 0 };
            *w++ = (char)strtol(hex, NULL, 16);
            r += 2;
        } else if (*r == '+') {
            *w++ = ' ';
        } else {
            *w++ = *r;
        }
    }
    *w = 0;
}

static bool query_param(httpd_req_t *req, const char *key, char *out, size_t n)
{
    char q[256];
    if (httpd_req_get_url_query_str(req, q, sizeof(q)) != ESP_OK) return false;
    return httpd_query_key_value(q, key, out, n) == ESP_OK;
}

static int read_body(httpd_req_t *req, uint8_t *buf, size_t max)
{
    size_t got = 0;
    int    timeouts = 0;
    while (got < max) {
        int r = httpd_req_recv(req, (char *)buf + got, max - got);
        if (r == HTTPD_SOCK_ERR_TIMEOUT) {
            if (++timeouts > 4) break;      /* a stalled client must not wedge the server */
            continue;
        }
        if (r <= 0) break;
        timeouts = 0;
        got += (size_t)r;
    }
    return (int)got;
}

static void safe_name(const char *in, char *out, size_t n)
{
    size_t w = 0;
    for (size_t i = 0; in[i] && w + 1 < n; i++) {
        char c = in[i];
        out[w++] = (isalnum((unsigned char)c) || c == '.' || c == '-' || c == '_')
                       ? (char)tolower((unsigned char)c)
                       : '_';
    }
    out[w] = 0;

    size_t l = strlen(out);
    if (l < 4 || (strcmp(out + l - 4, ".jpg") != 0 && strcmp(out + l - 4, "jpeg") != 0)) {
        if (l + 4 < n) strcat(out, ".jpg");
    }
    if (out[0] == '.' || out[0] == 0) snprintf(out, n, "photo.jpg");
}

/* ------------------------------------------------------------------- pages */

static esp_err_t root_get(httpd_req_t *req)
{
    httpd_resp_set_type(req, "text/html");
    if (s_setup_mode) {
        return httpd_resp_send(req, SETUP_HTML, HTTPD_RESP_USE_STRLEN);
    }
    return httpd_resp_send(req, (const char *)index_html_start,
                           (ssize_t)(index_html_end - index_html_start));
}

static esp_err_t catch_all(httpd_req_t *req)
{
    httpd_resp_set_status(req, "302 Found");
    httpd_resp_set_hdr(req, "Location", "http://192.168.4.1/");
    return httpd_resp_send(req, "", 0);
}

static void restart_task(void *arg)
{
    (void)arg;
    vTaskDelay(pdMS_TO_TICKS(800));
    esp_restart();
}

static esp_err_t setup_post(httpd_req_t *req)
{
    char body[300];
    int  len = httpd_req_recv(req, body, sizeof(body) - 1);
    if (len <= 0) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "no body");
    body[len] = 0;

    char ssid[33] = { 0 }, pass[65] = { 0 };
    for (char *kv = strtok(body, "&"); kv; kv = strtok(NULL, "&")) {
        char *eq = strchr(kv, '=');
        if (!eq) continue;
        *eq = 0;
        char *val = eq + 1;
        url_decode(val);
        if (strcmp(kv, "ssid") == 0) strncpy(ssid, val, sizeof(ssid) - 1);
        else if (strcmp(kv, "pass") == 0) strncpy(pass, val, sizeof(pass) - 1);
    }

    if (ssid[0] == 0) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "ssid required");

    wifi_save(ssid, pass);
    ESP_LOGI(TAG, "saved network '%s'", ssid);

    httpd_resp_set_type(req, "text/html");
    httpd_resp_send(req,
        "<!doctype html><meta name=viewport content='width=device-width'>"
        "<body style='background:#12151C;color:#E8EAEF;font:16px sans-serif;padding:40px'>"
        "Saved. Restarting — the frame will come back at <b>box.local</b>.</body>",
        HTTPD_RESP_USE_STRLEN);

    xTaskCreate(restart_task, "restart", 2048, NULL, 3, NULL);
    return ESP_OK;
}

/* ------------------------------------------------------------------ status */

static esp_err_t status_get(httpd_req_t *req)
{
    char buf[160];
    snprintf(buf, sizeof(buf), "{\"mode\":\"%s\",\"connected\":%s,\"host\":\"box.local\"}",
             s_setup_mode ? "setup" : "station",
             wifi_is_connected() ? "true" : "false");
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, buf, HTTPD_RESP_USE_STRLEN);
}

/* ---------------------------------------------------------------- settings */

static esp_err_t settings_read(httpd_req_t *req)
{
    const frame_settings_t *s = settings_get();
    char buf[320];
    snprintf(buf, sizeof(buf),
             "{\"interval_s\":%d,\"clock_on\":%d,\"clock_style\":%d,\"clock_size\":%d,"
             "\"clock_corner\":%d,\"clock_24h\":%d,\"show_date\":%d,"
             "\"tz_offset_min\":%d,\"color\":\"#%06X\"}",
             s->interval_s, s->clock_on, s->clock_style, s->clock_size, s->clock_corner,
             s->clock_24h, s->show_date, s->tz_offset_min, (unsigned)s->clock_color);
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, buf, HTTPD_RESP_USE_STRLEN);
}

static esp_err_t settings_write(httpd_req_t *req)
{
    char body[512];
    int  len = read_body(req, (uint8_t *)body, sizeof(body) - 1);
    if (len <= 0) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "no body");
    body[len] = 0;

    cJSON *j = cJSON_Parse(body);
    if (!j) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "bad json");

    frame_settings_t *s = settings_mut();
    cJSON *v;

    if ((v = cJSON_GetObjectItemCaseSensitive(j, "clock_on")) && cJSON_IsNumber(v))
        s->clock_on = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "clock_style")) && cJSON_IsNumber(v))
        s->clock_style = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "clock_24h")) && cJSON_IsNumber(v))
        s->clock_24h = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "clock_size")) && cJSON_IsNumber(v))
        s->clock_size = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "clock_corner")) && cJSON_IsNumber(v))
        s->clock_corner = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "show_date")) && cJSON_IsNumber(v))
        s->show_date = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "interval_s")) && cJSON_IsNumber(v))
        s->interval_s = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "tz_offset_min")) && cJSON_IsNumber(v))
        s->tz_offset_min = v->valueint;
    if ((v = cJSON_GetObjectItemCaseSensitive(j, "color")) && cJSON_IsString(v)) {
        const char *c = v->valuestring;
        if (c[0] == '#') c++;
        s->clock_color = (uint32_t)strtoul(c, NULL, 16);
    }
    cJSON_Delete(j);

    settings_save();
    ESP_LOGI(TAG, "settings saved: interval %ds, clock %d", settings_get()->interval_s,
             settings_get()->clock_on);

    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, "{\"ok\":true}", HTTPD_RESP_USE_STRLEN);
}

/* ------------------------------------------------------------------ photos */

static esp_err_t photos_get(httpd_req_t *req)
{
    httpd_resp_set_type(req, "application/json");
    httpd_resp_sendstr_chunk(req, "[");

    int n = photos_count();
    for (int i = 0; i < n; i++) {
        char item[96];
        snprintf(item, sizeof(item), "%s{\"name\":\"%s\"}",
                 i ? "," : "", photos_name(i));
        httpd_resp_sendstr_chunk(req, item);
    }
    httpd_resp_sendstr_chunk(req, "]");
    return httpd_resp_sendstr_chunk(req, NULL);
}

static esp_err_t upload_post(httpd_req_t *req)
{
    char raw[96] = { 0 }, name[64];
    if (!query_param(req, "name", raw, sizeof(raw))) {
        return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "name required");
    }
    safe_name(raw, name, sizeof(name));

    int len = req->content_len;
    if (len <= 0 || len > 4 * 1024 * 1024) {
        return httpd_resp_send_err(req, HTTPD_413_CONTENT_TOO_LARGE, "bad size");
    }

    uint8_t *buf = heap_caps_malloc((size_t)len, MALLOC_CAP_SPIRAM);
    if (!buf) return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "no mem");

    int got = read_body(req, buf, (size_t)len);
    ESP_LOGI(TAG, "upload %s: %d of %d bytes", name, (int)got, (int)len);
    bool ok = (got == len) && photos_save(name, buf, (size_t)len);
    free(buf);

    if (!ok) return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "save failed");
    ESP_LOGI(TAG, "stored %s (%d bytes)", name, len);

    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, "{\"ok\":true}", HTTPD_RESP_USE_STRLEN);
}

static esp_err_t delete_post(httpd_req_t *req)
{
    char raw[96] = { 0 }, name[64];
    if (!query_param(req, "name", raw, sizeof(raw))) {
        return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "name required");
    }
    safe_name(raw, name, sizeof(name));
    bool ok = photos_remove(name);

    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, ok ? "{\"ok\":true}" : "{\"ok\":false}",
                           HTTPD_RESP_USE_STRLEN);
}

static esp_err_t next_post(httpd_req_t *req)
{
    char raw[96];
    if (query_param(req, "name", raw, sizeof(raw))) {
        char name[64];
        safe_name(raw, name, sizeof(name));
        photos_request(name);
    } else {
        photos_next();
    }
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, "{\"ok\":true}", HTTPD_RESP_USE_STRLEN);
}

static esp_err_t img_get(httpd_req_t *req)
{
    char raw[128], name[64];
    const char *uri = req->uri + 5;                 /* skip "/img/" */
    strncpy(raw, uri, sizeof(raw) - 1);
    raw[sizeof(raw) - 1] = 0;
    url_decode(raw);
    safe_name(raw, name, sizeof(name));

    char path[96];
    snprintf(path, sizeof(path), "/spiffs/%s", name);

    FILE *f = fopen(path, "rb");
    if (!f) return httpd_resp_send_err(req, HTTPD_404_NOT_FOUND, "not found");

    httpd_resp_set_type(req, "image/jpeg");
    char buf[2048];
    size_t r;
    while ((r = fread(buf, 1, sizeof(buf), f)) > 0) {
        if (httpd_resp_send_chunk(req, buf, (ssize_t)r) != ESP_OK) break;
    }
    fclose(f);
    return httpd_resp_send_chunk(req, NULL, 0);
}

/* -------------------------------------------------------------------- start */

void web_set_setup_mode(bool setup_mode) { s_setup_mode = setup_mode; }

void web_start(bool setup_mode)
{
    s_setup_mode = setup_mode;

    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.max_uri_handlers   = 16;
    cfg.uri_match_fn       = httpd_uri_match_wildcard;
    cfg.stack_size         = 8192;
    cfg.max_open_sockets   = 8;
    cfg.lru_purge_enable   = true;    /* browsers hold connections; recycle the oldest */
    cfg.keep_alive_enable  = false;
    cfg.recv_wait_timeout  = 5;
    cfg.send_wait_timeout  = 5;

    httpd_handle_t srv = NULL;
    if (httpd_start(&srv, &cfg) != ESP_OK) {
        ESP_LOGE(TAG, "httpd start failed");
        return;
    }

    static const httpd_uri_t routes[] = {
        { .uri = "/",              .method = HTTP_GET,  .handler = root_get      },
        { .uri = "/setup",         .method = HTTP_POST, .handler = setup_post    },
        { .uri = "/api/status",    .method = HTTP_GET,  .handler = status_get    },
        { .uri = "/api/settings",  .method = HTTP_GET,  .handler = settings_read },
        { .uri = "/api/settings",  .method = HTTP_POST, .handler = settings_write},
        { .uri = "/api/photos",    .method = HTTP_GET,  .handler = photos_get    },
        { .uri = "/api/delete",    .method = HTTP_POST, .handler = delete_post   },
        { .uri = "/api/next",      .method = HTTP_POST, .handler = next_post     },
        { .uri = "/upload",        .method = HTTP_POST, .handler = upload_post   },
        { .uri = "/img/*",         .method = HTTP_GET,  .handler = img_get       },
    };
    for (size_t i = 0; i < sizeof(routes) / sizeof(routes[0]); i++) {
        httpd_register_uri_handler(srv, &routes[i]);
    }

    if (setup_mode) {
        httpd_uri_t any = { .uri = "/*", .method = HTTP_GET, .handler = catch_all };
        httpd_register_uri_handler(srv, &any);
    }

    ESP_LOGI(TAG, "http server up (%s mode)", setup_mode ? "setup" : "station");
}

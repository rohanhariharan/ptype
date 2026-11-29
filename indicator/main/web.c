#include "web.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "bsp/esp-bsp.h"
#include "cJSON.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "ui.h"

#define MAX_OPTIONS 6
#include "wifi.h"

static const char *TAG = "web";

static bool s_setup_mode;
static char s_json[256] = "{\"state\":\"offline\",\"title\":\"\",\"elapsed_s\":0}";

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
"<h1>Connect this display</h1>"
"<p>It is broadcasting <b>box-setup</b>. Join that network, then type your own "
"Wi-Fi here. It will restart and appear at box.local.</p>"
"<form method=post action=/setup>"
"<label>Network name</label><input name=ssid maxlength=32 required>"
"<label>Password</label><input name=pass type=password maxlength=64>"
"<button>Join network</button></form></main></body></html>";

static const char DEBUG_HTML[] =
"<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
"<title>box.local</title><body style='margin:0;background:#12151C;color:#E8EAEF;"
"font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;padding:28px'>"
"<pre id=s>loading</pre><script>"
"setInterval(async()=>{const r=await fetch('/api/agent');"
"document.getElementById('s').textContent=JSON.stringify(await r.json(),null,2)},1000)"
"</script></body>";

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

static int read_body(httpd_req_t *req, char *buf, size_t max)
{
    size_t got = 0;
    int    timeouts = 0;
    while (got < max) {
        int r = httpd_req_recv(req, buf + got, max - got);
        if (r == HTTPD_SOCK_ERR_TIMEOUT) {
            if (++timeouts > 4) break;
            continue;
        }
        if (r <= 0) break;
        timeouts = 0;
        got += (size_t)r;
    }
    return (int)got;
}

static esp_err_t root_get(httpd_req_t *req)
{
    httpd_resp_set_type(req, "text/html");
    return httpd_resp_send(req, s_setup_mode ? SETUP_HTML : DEBUG_HTML,
                           HTTPD_RESP_USE_STRLEN);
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
        "Saved. Restarting.</body>", HTTPD_RESP_USE_STRLEN);
    xTaskCreate(restart_task, "restart", 2048, NULL, 3, NULL);
    return ESP_OK;
}

static esp_err_t agent_get(httpd_req_t *req)
{
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, s_json, HTTPD_RESP_USE_STRLEN);
}

static esp_err_t agent_post(httpd_req_t *req)
{
    char body[512];
    int  len = read_body(req, body, sizeof(body) - 1);
    if (len <= 0) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "no body");
    body[len] = 0;

    cJSON *j = cJSON_Parse(body);
    if (!j) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "bad json");

    cJSON *st = cJSON_GetObjectItemCaseSensitive(j, "state");
    cJSON *ti = cJSON_GetObjectItemCaseSensitive(j, "title");
    cJSON *el = cJSON_GetObjectItemCaseSensitive(j, "elapsed_s");
    cJSON *ic = cJSON_GetObjectItemCaseSensitive(j, "icon");

    const char *state = cJSON_IsString(st) ? st->valuestring : "idle";
    const char *title = cJSON_IsString(ti) ? ti->valuestring : "";
    const char *icon  = cJSON_IsString(ic) ? ic->valuestring : "";
    int elapsed = cJSON_IsNumber(el) ? el->valueint : 0;

    bsp_display_lock(200);
    ui_agent(state, title, elapsed, icon);
    bsp_display_unlock();

    snprintf(s_json, sizeof(s_json),
             "{\"state\":\"%s\",\"title\":\"%s\",\"elapsed_s\":%d,\"icon\":\"%s\"}",
             state, title, elapsed, icon);

    cJSON_Delete(j);
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, "{\"ok\":true}", HTTPD_RESP_USE_STRLEN);
}

static esp_err_t question_post(httpd_req_t *req)
{
    char body[2048];
    int  len = read_body(req, body, sizeof(body) - 1);
    if (len <= 0) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "no body");
    body[len] = 0;

    cJSON *j = cJSON_Parse(body);
    if (!j) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "bad json");

    const char *q   = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j, "question"));
    const char *fid = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j, "form_id"));
    const char *fld = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j, "field"));
    const char *sid = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j, "session_id"));
    const char *cb  = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(j, "cb"));
    cJSON *multi    = cJSON_GetObjectItemCaseSensitive(j, "multi");

    const char *labels[MAX_OPTIONS] = { 0 };
    const char *values[MAX_OPTIONS] = { 0 };
    int n = 0;

    cJSON *opts = cJSON_GetObjectItemCaseSensitive(j, "options");
    cJSON *o;
    cJSON_ArrayForEach(o, opts) {
        if (n >= MAX_OPTIONS) break;
        labels[n] = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(o, "label"));
        values[n] = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(o, "value"));
        if (labels[n]) n++;
    }

    bsp_display_lock(200);
    ui_question(q ? q : "", labels, values, n, fid ? fid : "", fld ? fld : "",
                sid ? sid : "", cb ? cb : "",
                cJSON_IsTrue(multi));
    bsp_display_unlock();

    cJSON_Delete(j);
    httpd_resp_set_type(req, "application/json");
    return httpd_resp_send(req, "{\"ok\":true}", HTTPD_RESP_USE_STRLEN);
}

const char *web_state_json(void) { return s_json; }

void web_start(bool setup_mode)
{
    s_setup_mode = setup_mode;

    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.max_uri_handlers  = 8;
    cfg.uri_match_fn      = httpd_uri_match_wildcard;
    cfg.stack_size        = 6144;
    cfg.max_open_sockets  = 8;
    cfg.lru_purge_enable  = true;
    cfg.keep_alive_enable = false;

    httpd_handle_t srv = NULL;
    if (httpd_start(&srv, &cfg) != ESP_OK) {
        ESP_LOGE(TAG, "httpd start failed");
        return;
    }

    static const httpd_uri_t routes[] = {
        { .uri = "/",             .method = HTTP_GET,  .handler = root_get      },
        { .uri = "/setup",        .method = HTTP_POST, .handler = setup_post    },
        { .uri = "/api/agent",    .method = HTTP_GET,  .handler = agent_get     },
        { .uri = "/api/agent",    .method = HTTP_POST, .handler = agent_post    },
        { .uri = "/api/question", .method = HTTP_POST, .handler = question_post },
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

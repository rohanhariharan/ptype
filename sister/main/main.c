#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "bsp/esp-bsp.h"
#include "esp_log.h"
#include "esp_sntp.h"
#include "nvs_flash.h"

#include "audio.h"
#include "call.h"
#include "ui.h"
#include "wifi.h"

#if __has_include("secrets.h")
#include "secrets.h"
#define HAS_SECRETS 1
#endif

static const char *TAG = "sister";

static void timezone_setup(void)
{
    setenv("TZ", "EST5EDT,M3.2.0,M11.1.0", 1);
    tzset();
}

/* Only valid once the network stack is up: SNTP uses tcpip_callback. */
static void sntp_start(void)
{
    esp_sntp_setoperatingmode(ESP_SNTP_OPMODE_POLL);
    esp_sntp_setservername(0, "pool.ntp.org");
    esp_sntp_init();
}

void app_main(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        nvs_flash_erase();
        nvs_flash_init();
    }

    bsp_display_start();

    /* tzset is safe before the network; SNTP is started after Wi-Fi. */
    timezone_setup();

    bsp_display_lock(0);
    ui_start();
    bsp_display_unlock();

    if (!audio_start()) {
        ESP_LOGE(TAG, "audio did not start");
    }

    char ssid[33] = { 0 }, pass[65] = { 0 };
    bool have = wifi_load(ssid, sizeof(ssid), pass, sizeof(pass));

#ifdef HAS_SECRETS
    if (!have && WIFI_SSID[0] != '\0') {
        strncpy(ssid, WIFI_SSID, sizeof(ssid) - 1);
        strncpy(pass, WIFI_PASS, sizeof(pass) - 1);
        wifi_save(ssid, pass);
        have = true;
    }
#endif

    if (have && wifi_connect(ssid, pass, 20000)) {
        ESP_LOGI(TAG, "online on '%s'", ssid);
        sntp_start();
    } else {
        char ip[16] = { 0 };
        wifi_start_ap(ip, sizeof(ip));
    }

    call_start();
    ESP_LOGI(TAG, "sister up");
}

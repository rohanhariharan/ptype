#include <string.h>

#include "bsp/esp-bsp.h"
#include "esp_log.h"
#include "nvs_flash.h"

#include "ui.h"
#include "web.h"
#include "wifi.h"

#if __has_include("secrets.h")
#include "secrets.h"
#define HAS_SECRETS 1
#endif

static const char *TAG = "indicator";

void app_main(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        nvs_flash_erase();
        nvs_flash_init();
    }

    bsp_display_start();
    bsp_display_lock(0);
    ui_start();
    bsp_display_unlock();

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
        bsp_display_lock(0);
        ui_status("box.local", "waiting for the bridge");
        bsp_display_unlock();
        web_start(false);
    } else {
        char ip[16] = { 0 };
        wifi_start_ap(ip, sizeof(ip));
        bsp_display_lock(0);
        ui_status("box-setup", "join this Wi-Fi, then open http://192.168.4.1");
        bsp_display_unlock();
        web_start(true);
    }

    ESP_LOGI(TAG, "indicator up");
}

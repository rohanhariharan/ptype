#include <string.h>

#include "bsp/esp-bsp.h"
#include "esp_log.h"
#include "esp_sntp.h"
#include "nvs_flash.h"

#include "photos.h"
#include "settings.h"
#include "ui.h"
#include "web.h"
#include "wifi.h"

#if __has_include("secrets.h")
#include "secrets.h"
#define HAS_SECRETS 1
#endif

static const char *TAG = "frame";

static void time_sync(void)
{
    esp_sntp_setoperatingmode(ESP_SNTP_OPMODE_POLL);
    esp_sntp_setservername(0, "pool.ntp.org");
    esp_sntp_init();
    ESP_LOGI(TAG, "SNTP started");
}

void app_main(void)
{
    esp_err_t err = nvs_flash_init();
    if (err == ESP_ERR_NVS_NO_FREE_PAGES || err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        nvs_flash_erase();
        nvs_flash_init();
    }

    settings_load();

    bsp_display_start();
    bsp_display_lock(0);
    ui_start();
    bsp_display_unlock();

    /* Storage and the slideshow first: it keeps decoding while the radio
     * comes up, so the panel is never a blank rectangle waiting on Wi-Fi. */
    if (photos_begin()) {
        if (photos_count() > 0) {
            photos_next();
        } else {
            bsp_display_lock(0);
            ui_status("box.local", "open this address to add photos");
            bsp_display_unlock();
        }
    } else {
        bsp_display_lock(0);
        ui_status("storage error", "the photo partition did not mount");
        bsp_display_unlock();
    }

    char ssid[33] = { 0 }, pass[65] = { 0 };
    bool have = wifi_load(ssid, sizeof(ssid), pass, sizeof(pass));

#ifdef HAS_SECRETS
    if (!have && WIFI_SSID[0] != '\0') {
        strncpy(ssid, WIFI_SSID, sizeof(ssid) - 1);
        strncpy(pass, WIFI_PASS, sizeof(pass) - 1);
        wifi_save(ssid, pass);
        have = true;
        ESP_LOGI(TAG, "using network from secrets.h");
    }
#endif

    if (have && wifi_connect(ssid, pass, 20000)) {
        ESP_LOGI(TAG, "online on '%s'", ssid);
        time_sync();
        web_start(false);
    } else {
        char ip[16] = { 0 };
        wifi_start_ap(ip, sizeof(ip));
        bsp_display_lock(0);
        ui_status("box-setup", "join this Wi-Fi, then open\nhttp://192.168.4.1");
        bsp_display_unlock();
        web_start(true);
    }

    ESP_LOGI(TAG, "frame up");
}

#include <string.h>

#include "bsp/esp-bsp.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"

#include "ui.h"
#include "web.h"
#include "wifi.h"

#if __has_include("secrets.h")
#include "secrets.h"
#define HAS_SECRETS 1
#endif

static const char *TAG = "indicator";

#define BTN_GPIO     0
#define BTN_HOLD_US  600000      /* short tap cycles, hold sends */

static void button_task(void *arg)
{
    (void)arg;
    gpio_config_t io = {
        .pin_bit_mask = 1ULL << BTN_GPIO,
        .mode         = GPIO_MODE_INPUT,
        .pull_up_en   = GPIO_PULLUP_ENABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type    = GPIO_INTR_DISABLE,
    };
    gpio_config(&io);

    bool    down = false;
    bool    fired = false;
    int64_t t0 = 0;

    for (;;) {
        if (gpio_get_level(BTN_GPIO) == 0) {
            if (!down) {
                vTaskDelay(pdMS_TO_TICKS(20));
                if (gpio_get_level(BTN_GPIO) != 0) {
                    vTaskDelay(pdMS_TO_TICKS(20));
                    continue;
                }
                down  = true;
                fired = false;
                t0    = esp_timer_get_time();
            }
            if (!fired && esp_timer_get_time() - t0 >= BTN_HOLD_US) {
                fired = true;
                bsp_display_lock(200);
                ui_question_confirm();
                bsp_display_unlock();
            }
        } else if (down) {
            down = false;
            if (!fired) {
                bsp_display_lock(200);
                ui_question_next();
                bsp_display_unlock();
            }
        }
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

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

    xTaskCreatePinnedToCore(button_task, "button", 3072, NULL, 3, NULL, 0);

    ESP_LOGI(TAG, "indicator up");
}

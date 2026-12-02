#include <string.h>

#include "bsp/esp-bsp.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"

#include "audio.h"
#include "call.h"
#include "ui.h"
#include "wifi.h"
#include "ws.h"

#if __has_include("secrets.h")
#include "secrets.h"
#define HAS_SECRETS 1
#endif

static const char *TAG = "sister";

/* The Mac running sister/server/server.py. */
#define SERVER_URL  "ws://10.0.0.224:8001/"
#define BTN_GPIO    0

static volatile bool s_recording;

static void capture_task(void *arg)
{
    (void)arg;
    int16_t buf[1024];
    for (;;) {
        if (!s_recording) {
            vTaskDelay(pdMS_TO_TICKS(20));
            continue;
        }
        int n = audio_read_mono(buf, 1024);
        if (n > 0) ws_send_pcm(buf, n);
    }
}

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

    bool down = false;
    int  beat = 0;
    for (;;) {
        if (++beat >= 250) {                 /* ~5 s */
            beat = 0;
            ESP_LOGI(TAG, "gpio0=%d ws=%d rec=%d", gpio_get_level(BTN_GPIO),
                     ws_connected(), s_recording);
        }
        if (gpio_get_level(BTN_GPIO) == 0) {
            if (!down) {
                vTaskDelay(pdMS_TO_TICKS(20));
                if (gpio_get_level(BTN_GPIO) == 0) {
                    down = true;
                    ESP_LOGI(TAG, "button down");
                    ui_partial("Listening...");
                    s_recording = true;
                    ws_send_start();
                }
            }
        } else if (down) {
            down = false;
            ESP_LOGI(TAG, "button up");
            s_recording = false;
            vTaskDelay(pdMS_TO_TICKS(80));      /* let the last chunk go out */
            ws_send_end();
            ui_thinking();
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
        ui_status("Ready when you are");
        ws_start(SERVER_URL);
        call_start();
    } else {
        char ip[16] = { 0 };
        wifi_start_ap(ip, sizeof(ip));
        ui_status("Join the box-setup Wi-Fi");
        call_start();
    }

    xTaskCreatePinnedToCore(capture_task, "capture", 4096, NULL, 6, NULL, 1);
    xTaskCreatePinnedToCore(button_task, "button", 3072, NULL, 5, NULL, 0);

    ESP_LOGI(TAG, "sister up");
}

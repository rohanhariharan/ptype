#include "bsp/esp-bsp.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs_flash.h"

#include "audio.h"
#include "pmu.h"
#include "ui.h"

static const char *TAG = "groovebox";

/* The board's side button sits on the boot-strap pin, active low.
 * Tap = next kit, hold = metronome on/off. */
#define SIDE_BTN_GPIO 0
#define SIDE_HOLD_MS  600

/* PWR is the AXP2101's power key, not a GPIO: short press = play/stop.
 * A long press is still the PMU's hardware power-off. */
static void pmu_task(void *arg)
{
    (void)arg;
    if (!pmu_init()) {
        ESP_LOGW(TAG, "power key unavailable — transport stays on screen");
        vTaskDelete(NULL);
        return;
    }

    for (;;) {
        if (pmu_pwrkey_short()) {
            bsp_display_lock(100);
            ui_transport_toggle();
            bsp_display_unlock();
        }
        vTaskDelay(pdMS_TO_TICKS(40));
    }
}

static void side_button_task(void *arg)
{
    (void)arg;
    gpio_config_t io = {
        .pin_bit_mask = 1ULL << SIDE_BTN_GPIO,
        .mode         = GPIO_MODE_INPUT,
        .pull_up_en   = GPIO_PULLUP_ENABLE,
        .pull_down_en = GPIO_PULLDOWN_DISABLE,
        .intr_type    = GPIO_INTR_DISABLE,
    };
    gpio_config(&io);

    bool    down  = false;
    bool    fired = false;                 /* long press already acted */
    int64_t t0    = 0;

    for (;;) {
        if (gpio_get_level(SIDE_BTN_GPIO) == 0) {
            if (!down) {
                vTaskDelay(pdMS_TO_TICKS(20));          /* debounce */
                if (gpio_get_level(SIDE_BTN_GPIO) != 0) {
                    vTaskDelay(pdMS_TO_TICKS(20));
                    continue;
                }
                down  = true;
                fired = false;
                t0    = esp_timer_get_time();
            }
            if (!fired && (esp_timer_get_time() - t0) >= (int64_t)SIDE_HOLD_MS * 1000) {
                fired = true;
                bsp_display_lock(100);
                ui_metronome_toggle();
                bsp_display_unlock();
            }
        } else if (down) {
            down = false;
            if (!fired) {
                bsp_display_lock(100);
                ui_kit_next();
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

    if (!audio_start()) {
        ESP_LOGE(TAG, "audio did not start — the UI will show but there is no sound");
    }

    bsp_display_lock(0);
    ui_start();
    bsp_display_unlock();

    xTaskCreatePinnedToCore(side_button_task, "sidebtn", 3072, NULL, 3, NULL, 0);
    xTaskCreatePinnedToCore(pmu_task, "pmu", 4096, NULL, 3, NULL, 0);

    ESP_LOGI(TAG, "groovebox up");
}

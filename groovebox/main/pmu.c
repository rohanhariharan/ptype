/*
 * pmu.c — reading the PWRKEY button off the AXP2101.
 *
 * The power button does not land on an ESP32 pin. It drives the PMU's PWRKEY
 * input, and the PMU records short/long presses in its interrupt status
 * registers (INTSTS2, bit 3 = short press). We enable that interrupt, poll the
 * status register, and clear it by writing the bit back.
 *
 * Register map per the AXP2101 datasheet / XPowersLib:
 *   0x03  chip id          0x4A for AXP2101
 *   0x41  INTEN2           bit 3 enables PWRKEY short-press IRQ
 *   0x49  INTSTS2          bit 3 set on short press, write 1 to clear
 */
#include "pmu.h"

#include "bsp/esp-bsp.h"
#include "driver/i2c_master.h"
#include "esp_log.h"

static const char *TAG = "pmu";

#define AXP2101_ADDR     0x34
#define REG_CHIP_ID      0x03
#define REG_INTEN2       0x41
#define REG_INTSTS2      0x49
#define PKEY_SHORT_BIT   0x08

static i2c_master_dev_handle_t s_dev;

static esp_err_t rd(uint8_t reg, uint8_t *v)
{
    return i2c_master_transmit_receive(s_dev, &reg, 1, v, 1, 100);
}

static esp_err_t wr(uint8_t reg, uint8_t v)
{
    uint8_t b[2] = { reg, v };
    return i2c_master_transmit(s_dev, b, 2, 100);
}

bool pmu_init(void)
{
    i2c_master_bus_handle_t bus = bsp_i2c_get_handle();
    if (!bus) {
        ESP_LOGE(TAG, "no i2c bus");
        return false;
    }

    i2c_device_config_t cfg = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7,
        .device_address  = AXP2101_ADDR,
        .scl_speed_hz    = 400000,
    };
    if (i2c_master_bus_add_device(bus, &cfg, &s_dev) != ESP_OK) {
        ESP_LOGE(TAG, "add device failed");
        return false;
    }

    uint8_t id = 0;
    if (rd(REG_CHIP_ID, &id) != ESP_OK) {
        ESP_LOGE(TAG, "PMU did not answer");
        return false;
    }
    ESP_LOGI(TAG, "AXP2101 chip id 0x%02x", id);

    uint8_t en = 0;
    if (rd(REG_INTEN2, &en) == ESP_OK) {
        wr(REG_INTEN2, en | PKEY_SHORT_BIT);
    }
    wr(REG_INTSTS2, 0xFF);          /* drop any stale latched bits */
    return true;
}

bool pmu_pwrkey_short(void)
{
    uint8_t st = 0;
    if (rd(REG_INTSTS2, &st) != ESP_OK) return false;
    if (!(st & PKEY_SHORT_BIT)) return false;

    wr(REG_INTSTS2, PKEY_SHORT_BIT);
    return true;
}

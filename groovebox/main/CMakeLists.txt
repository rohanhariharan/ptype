idf_component_register(
    SRCS "main.c" "audio.c" "ui.c" "pmu.c"
    INCLUDE_DIRS "."
    REQUIRES lvgl
    PRIV_REQUIRES waveshare__esp32_s3_touch_lcd_4b espressif__esp_codec_dev nvs_flash esp_driver_gpio esp_timer esp_driver_i2c
)

# Same LVGL include contract the Waveshare demo and device/ build against.
idf_component_get_property(LVGL_LIB lvgl__lvgl COMPONENT_LIB)
target_compile_options(${LVGL_LIB} PRIVATE -DLV_LVGL_H_INCLUDE_SIMPLE)
target_compile_definitions(${COMPONENT_LIB} PRIVATE LV_LVGL_H_INCLUDE_SIMPLE)

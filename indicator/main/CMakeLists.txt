idf_component_register(
    SRCS "main.c" "wifi.c" "web.c" "ui.c" "fonts/ui_26.c" "fonts/ui_72.c" "fonts/icons_96.c"
    INCLUDE_DIRS "." "fonts"
    REQUIRES lvgl esp_wifi esp_event esp_netif nvs_flash esp_http_server mdns json esp_timer
             esp_http_client esp_driver_gpio
    PRIV_REQUIRES waveshare__esp32_s3_touch_lcd_4b
)

# Same LVGL include contract the Waveshare demo and device/ build against.
idf_component_get_property(LVGL_LIB lvgl__lvgl COMPONENT_LIB)
target_compile_options(${LVGL_LIB} PRIVATE -DLV_LVGL_H_INCLUDE_SIMPLE)
target_compile_definitions(${COMPONENT_LIB} PRIVATE LV_LVGL_H_INCLUDE_SIMPLE)

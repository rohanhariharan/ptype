idf_component_register(
    SRCS "main.c" "wifi.c" "ui.c" "audio.c" "ws.c" "call.c" "fonts/ui_26.c"
    INCLUDE_DIRS "." "fonts"
    EMBED_TXTFILES "index.html"
    REQUIRES lvgl esp_wifi esp_event esp_netif nvs_flash esp_timer esp_http_client esp_http_server
             espressif__esp_websocket_client mdns json
    PRIV_REQUIRES waveshare__esp32_s3_touch_lcd_4b espressif__esp_codec_dev esp_driver_gpio
)

# Same LVGL include contract the Waveshare demo and the other projects use.
idf_component_get_property(LVGL_LIB lvgl__lvgl COMPONENT_LIB)
target_compile_options(${LVGL_LIB} PRIVATE -DLV_LVGL_H_INCLUDE_SIMPLE)
target_compile_definitions(${COMPONENT_LIB} PRIVATE LV_LVGL_H_INCLUDE_SIMPLE)

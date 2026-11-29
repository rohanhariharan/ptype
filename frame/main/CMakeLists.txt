idf_component_register(
    SRCS "main.c" "wifi.c" "web.c" "ui.c" "settings.c" "photos.c"
         "fonts/time_200.c" "fonts/time_160.c"
    INCLUDE_DIRS "." "fonts"
    EMBED_TXTFILES "index.html"
    REQUIRES lvgl esp_wifi esp_event esp_netif nvs_flash esp_http_server mdns json
             spiffs esp_timer
    PRIV_REQUIRES waveshare__esp32_s3_touch_lcd_4b espressif__esp_codec_dev
                  espressif__esp_jpeg
)

# Same LVGL include contract the Waveshare demo and device/ build against.
idf_component_get_property(LVGL_LIB lvgl__lvgl COMPONENT_LIB)
target_compile_options(${LVGL_LIB} PRIVATE -DLV_LVGL_H_INCLUDE_SIMPLE)
target_compile_definitions(${COMPONENT_LIB} PRIVATE LV_LVGL_H_INCLUDE_SIMPLE)

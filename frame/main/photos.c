/*
 * photos.c — storage, JPEG decode and the slideshow.
 *
 * A 480x480 RGB565 frame is 460 kB, so both the decode buffer and the two
 * display buffers live in PSRAM. Decoding happens on its own task; only the
 * final "show this buffer" call touches LVGL.
 */
#include "photos.h"

#include <dirent.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <sys/stat.h>
#include <unistd.h>

#include "bsp/esp-bsp.h"
#include "esp_heap_caps.h"
#include "jpeg_decoder.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "esp_spiffs.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "lvgl.h"

#include "settings.h"
#include "ui.h"

static const char *TAG = "photos";

#define MOUNT      "/spiffs"
#define W          480
#define H          480
#define MAX_PHOTOS 64
#define NAME_LEN   64
#define MAX_JPEG   (4 * 1024 * 1024)

static char        s_names[MAX_PHOTOS][NAME_LEN];
static int         s_count;
static SemaphoreHandle_t s_lock;
static QueueHandle_t     s_queue;
static int         s_current = -1;

static uint16_t   *s_fb[2];
static int         s_fb_next;
static lv_image_dsc_t s_dsc[2];

static void photos_task(void *arg);

/* ---------------------------------------------------------------- storage */

static bool ext_is_jpeg(const char *n)
{
    size_t l = strlen(n);
    if (l < 5) return false;
    const char *e = n + l - 4;
    return strcasecmp(e, ".jpg") == 0 || strcasecmp(e, "jpeg") == 0;
}

static int cmp_name(const void *a, const void *b)
{
    return strcmp((const char *)a, (const char *)b);
}

static void scan(void)
{
    xSemaphoreTake(s_lock, portMAX_DELAY);
    s_count = 0;
    DIR *d = opendir(MOUNT);
    if (d) {
        struct dirent *e;
        while ((e = readdir(d)) && s_count < MAX_PHOTOS) {
            if (e->d_name[0] == '.' || !ext_is_jpeg(e->d_name)) continue;
            strncpy(s_names[s_count], e->d_name, NAME_LEN - 1);
            s_names[s_count][NAME_LEN - 1] = 0;
            s_count++;
        }
        closedir(d);
    }
    qsort(s_names, s_count, NAME_LEN, cmp_name);
    s_current = -1;
    xSemaphoreGive(s_lock);
    ESP_LOGI(TAG, "%d photo(s) in storage", s_count);
}

bool photos_begin(void)
{
    esp_vfs_spiffs_conf_t conf = {
        .base_path              = MOUNT,
        .partition_label        = "storage",
        .max_files              = 8,
        .format_if_mount_failed = true,
    };
    esp_err_t err = esp_vfs_spiffs_register(&conf);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "spiffs mount failed: %s", esp_err_to_name(err));
        return false;
    }

    s_lock = xSemaphoreCreateMutex();
    s_queue = xQueueCreate(1, NAME_LEN);

    for (int i = 0; i < 2; i++) {
        s_fb[i] = heap_caps_malloc(W * H * sizeof(uint16_t), MALLOC_CAP_SPIRAM);
        if (!s_fb[i]) {
            ESP_LOGE(TAG, "no PSRAM for frame buffer");
            return false;
        }
        memset(&s_dsc[i], 0, sizeof(s_dsc[i]));
        s_dsc[i].header.magic = LV_IMAGE_HEADER_MAGIC;
        s_dsc[i].header.cf    = LV_COLOR_FORMAT_RGB565;
        s_dsc[i].header.w     = W;
        s_dsc[i].header.h     = H;
        s_dsc[i].header.stride = W * 2;
        s_dsc[i].data_size    = W * H * 2;
        s_dsc[i].data         = (const uint8_t *)s_fb[i];
    }

    scan();
    xTaskCreatePinnedToCore(photos_task, "photos", 8192, NULL, 4, NULL, 1);
    return true;
}

int photos_count(void)
{
    xSemaphoreTake(s_lock, portMAX_DELAY);
    int n = s_count;
    xSemaphoreGive(s_lock);
    return n;
}

const char *photos_name(int index)
{
    /* Caller prints it immediately; the list only changes from the web task. */
    if (index < 0 || index >= s_count) return "";
    return s_names[index];
}

bool photos_save(const char *name, const uint8_t *data, size_t len)
{
    if (len == 0 || len > MAX_JPEG) return false;

    char path[NAME_LEN + 8];
    snprintf(path, sizeof(path), MOUNT "/%s", name);
    FILE *f = fopen(path, "wb");
    if (!f) {
        ESP_LOGE(TAG, "cannot create %s", path);
        return false;
    }
    size_t wrote = fwrite(data, 1, len, f);
    fclose(f);
    if (wrote != len) {
        unlink(path);
        return false;
    }

    scan();
    photos_request(name);
    return true;
}

bool photos_remove(const char *name)
{
    char path[NAME_LEN + 8];
    snprintf(path, sizeof(path), MOUNT "/%s", name);
    if (unlink(path) != 0) return false;
    scan();
    return true;
}


/* ---------------------------------------------------------------- EXIF */

static uint16_t rd16(const uint8_t *p, int le)
{
    return le ? (uint16_t)(p[0] | (p[1] << 8)) : (uint16_t)((p[0] << 8) | p[1]);
}

static uint32_t rd32(const uint8_t *p, int le)
{
    return le ? ((uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24))
              : (((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | (uint32_t)p[3]);
}

/* EXIF Orientation (tag 0x0112): 1 = as stored, 6 = rotate 90 CW, 8 = 90 CCW,
 * 3 = 180, 2/4/5/7 are the mirrored variants. Phones write this instead of
 * rotating the pixels, so without it portrait shots come out sideways. */
static int exif_orientation(const uint8_t *jpg, size_t len)
{
    if (len < 4 || jpg[0] != 0xFF || jpg[1] != 0xD8) return 1;

    size_t i = 2;
    while (i + 4 <= len) {
        if (jpg[i] != 0xFF) { i++; continue; }
        uint8_t m = jpg[i + 1];
        if (m == 0xFF) { i++; continue; }
        if (m == 0xD8 || m == 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
        if (m == 0xDA || m == 0xD9) break;

        uint16_t slen = (uint16_t)((jpg[i + 2] << 8) | jpg[i + 3]);
        if (slen < 2 || i + 2 + slen > len) break;

        const uint8_t *p    = jpg + i + 4;
        size_t         plen = (size_t)slen - 2;

        if (m == 0xE1 && plen >= 14 && memcmp(p, "Exif\0\0", 6) == 0) {
            const uint8_t *t    = p + 6;
            size_t         tlen = plen - 6;
            if (tlen >= 8) {
                int      le  = (t[0] == 'I' && t[1] == 'I');
                uint32_t off = rd32(t + 4, le);
                if (off + 2 <= tlen) {
                    const uint8_t *ifd = t + off;
                    size_t n = rd16(ifd, le);
                    for (size_t k = 0; k < n; k++) {
                        const uint8_t *e = ifd + 2 + k * 12;
                        if ((size_t)(e + 12 - t) > tlen) break;
                        if (rd16(e, le) != 0x0112) continue;
                        if (rd16(e + 2, le) == 3 && rd32(e + 4, le) >= 1) {
                            uint16_t v = rd16(e + 8, le);
                            if (v >= 1 && v <= 8) return v;
                        }
                    }
                }
            }
            break;
        }
        i += 2 + slen;
    }
    return 1;
}

/* ----------------------------------------------------------- decode/render */


static void cover_resize(const uint16_t *src, int sw, int sh, int orient, uint16_t *dst)
{
    /* Work in "displayed" space: orientation 5-8 swap width and height. */
    int rotated = (orient >= 5);
    int dw = rotated ? sh : sw;
    int dh = rotated ? sw : sh;

    float scale = fmaxf((float)W / dw, (float)H / dh);
    float ox    = ((float)dw * scale - W) * 0.5f;
    float oy    = ((float)dh * scale - H) * 0.5f;

    for (int y = 0; y < H; y++) {
        if ((y & 15) == 0) vTaskDelay(1);      /* keep IDLE1 / the watchdog fed */
        float dy = (y + 0.5f + oy) / scale - 0.5f;

        for (int x = 0; x < W; x++) {
            float dx = (x + 0.5f + ox) / scale - 0.5f;

            float sx, sy;
            switch (orient) {
            case 2:  sx = (float)(sw - 1) - dx; sy = dy;                        break;
            case 3:  sx = (float)(sw - 1) - dx; sy = (float)(sh - 1) - dy;      break;
            case 4:  sx = dx;                   sy = (float)(sh - 1) - dy;      break;
            case 5:  sx = dy;                   sy = dx;                        break;
            case 6:  sx = dy;                   sy = (float)(sh - 1) - dx;      break;
            case 7:  sx = (float)(sw - 1) - dy; sy = (float)(sh - 1) - dx;      break;
            case 8:  sx = (float)(sw - 1) - dy; sy = dx;                        break;
            default: sx = dx;                   sy = dy;                        break;
            }

            int   x0 = (int)floorf(sx), y0 = (int)floorf(sy);
            float fx = sx - (float)x0,  fy = sy - (float)y0;
            if (x0 < 0) { x0 = 0; fx = 0; }
            if (y0 < 0) { y0 = 0; fy = 0; }
            int x1 = x0 + 1; if (x1 >= sw) x1 = sw - 1;
            int y1 = y0 + 1; if (y1 >= sh) y1 = sh - 1;
            if (x0 >= sw) x0 = sw - 1;
            if (y0 >= sh) y0 = sh - 1;

            uint16_t c00 = src[y0 * sw + x0], c01 = src[y0 * sw + x1];
            uint16_t c10 = src[y1 * sw + x0], c11 = src[y1 * sw + x1];

            float r = ((c00 >> 11) & 0x1F) * (1 - fx) * (1 - fy) +
                      ((c01 >> 11) & 0x1F) * fx * (1 - fy) +
                      ((c10 >> 11) & 0x1F) * (1 - fx) * fy +
                      ((c11 >> 11) & 0x1F) * fx * fy;
            float g = ((c00 >> 5) & 0x3F) * (1 - fx) * (1 - fy) +
                      ((c01 >> 5) & 0x3F) * fx * (1 - fy) +
                      ((c10 >> 5) & 0x3F) * (1 - fx) * fy +
                      ((c11 >> 5) & 0x3F) * fx * fy;
            float b = (c00 & 0x1F) * (1 - fx) * (1 - fy) +
                      (c01 & 0x1F) * fx * (1 - fy) +
                      (c10 & 0x1F) * (1 - fx) * fy +
                      (c11 & 0x1F) * fx * fy;

            dst[y * W + x] = (uint16_t)(((int)(r + 0.5f) << 11) |
                                        ((int)(g + 0.5f) << 5) |
                                         (int)(b + 0.5f));
        }
    }
}

static bool show(const char *name)
{
    char path[NAME_LEN + 8];
    snprintf(path, sizeof(path), MOUNT "/%s", name);

    struct stat st;
    if (stat(path, &st) != 0 || st.st_size <= 0 || st.st_size > MAX_JPEG) return false;

    FILE *f = fopen(path, "rb");
    if (!f) return false;
    uint8_t *jpg = heap_caps_malloc(st.st_size, MALLOC_CAP_SPIRAM);
    if (!jpg) { fclose(f); return false; }
    size_t got = fread(jpg, 1, st.st_size, f);
    fclose(f);
    if (got != (size_t)st.st_size) { free(jpg); return false; }

    int orient = exif_orientation(jpg, got);

    esp_jpeg_image_cfg_t cfg = {
        .indata      = jpg,
        .indata_size = (uint32_t)got,
        .out_format  = JPEG_IMAGE_FORMAT_RGB565,
        .out_scale   = JPEG_IMAGE_SCALE_0,
        .flags       = { .swap_color_bytes = 0 },
    };
    esp_jpeg_image_output_t info;
    if (esp_jpeg_get_image_info(&cfg, &info) != ESP_OK) {
        ESP_LOGW(TAG, "%s: not a decodable JPEG", name);
        free(jpg);
        return false;
    }

    int w = info.width, h = info.height;
    int scale = 0;
    for (int sc = 3; sc >= 0; sc--) {
        if ((w >> sc) >= W && (h >> sc) >= H) { scale = sc; break; }
    }

    int sw = (w + (1 << scale) - 1) >> scale;
    int sh = (h + (1 << scale) - 1) >> scale;
    uint16_t *dec = heap_caps_malloc((size_t)sw * sh * 2, MALLOC_CAP_SPIRAM);
    if (!dec) {
        ESP_LOGE(TAG, "no PSRAM for a %dx%d decode", sw, sh);
        free(jpg);
        return false;
    }

    cfg.outbuf      = (uint8_t *)dec;
    cfg.outbuf_size = (uint32_t)sw * sh * 2;
    cfg.out_scale   = (esp_jpeg_image_scale_t)scale;

    esp_jpeg_image_output_t out;
    esp_err_t err = esp_jpeg_decode(&cfg, &out);
    free(jpg);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "%s: decode failed (%s)", name, esp_err_to_name(err));
        free(dec);
        return false;
    }

    int slot = s_fb_next;
    s_fb_next ^= 1;
    cover_resize(dec, out.width, out.height, orient, s_fb[slot]);
    free(dec);

    bsp_display_lock(1000);
    ui_set_image(&s_dsc[slot]);
    bsp_display_unlock();

    ESP_LOGI(TAG, "%s %dx%d -> scale 1/%d, orientation %d", name, w, h, 1 << scale, orient);
    return true;
}

static void request_name(const char *name)
{
    if (!s_queue || !name || !name[0]) return;
    char buf[NAME_LEN];
    strncpy(buf, name, NAME_LEN - 1);
    buf[NAME_LEN - 1] = 0;
    xQueueOverwrite(s_queue, buf);
}

void photos_request(const char *name) { request_name(name); }

void photos_next(void)
{
    xSemaphoreTake(s_lock, portMAX_DELAY);
    int n = s_count;
    if (n > 0) {
        s_current = (s_current + 1) % n;
        request_name(s_names[s_current]);
    }
    xSemaphoreGive(s_lock);
}

static void photos_task(void *arg)
{
    (void)arg;
    char name[NAME_LEN];
    int64_t last = esp_timer_get_time();

    for (;;) {
        if (xQueueReceive(s_queue, name, pdMS_TO_TICKS(500)) == pdTRUE) {
            if (show(name)) {
                xSemaphoreTake(s_lock, portMAX_DELAY);
                for (int i = 0; i < s_count; i++) {
                    if (strcmp(s_names[i], name) == 0) { s_current = i; break; }
                }
                xSemaphoreGive(s_lock);
            }
            last = esp_timer_get_time();
            continue;
        }

        const frame_settings_t *s = settings_get();
        if (esp_timer_get_time() - last > (int64_t)s->interval_s * 1000000) {
            last = esp_timer_get_time();
            if (photos_count() > 0) photos_next();
        }
    }
}

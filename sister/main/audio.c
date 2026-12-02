#include "audio.h"

#include <math.h>
#include <string.h>

#include "esp_heap_caps.h"

#include "bsp/esp-bsp.h"
#include "driver/i2s_std.h"
#include "esp_codec_dev.h"
#include "esp_log.h"

static const char *TAG = "audio";

#define SR 48000

static esp_codec_dev_handle_t s_spk;
static esp_codec_dev_handle_t s_mic;

bool audio_start(void)
{
    i2s_std_config_t cfg = {
        .clk_cfg  = I2S_STD_CLK_DEFAULT_CONFIG(SR),
        .slot_cfg = I2S_STD_PHILIP_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT,
                                                       I2S_SLOT_MODE_STEREO),
        .gpio_cfg = {
            .mclk = BSP_I2S_MCLK,
            .bclk = BSP_I2S_SCLK,
            .ws   = BSP_I2S_LCLK,
            .dout = BSP_I2S_DOUT,
            .din  = BSP_I2S_DSIN,
            .invert_flags = { .mclk_inv = false, .bclk_inv = false, .ws_inv = false },
        },
    };
    if (bsp_audio_init(&cfg) != ESP_OK) {
        ESP_LOGE(TAG, "i2s init failed");
        return false;
    }

    s_spk = bsp_audio_codec_speaker_init();
    if (!s_spk) {
        ESP_LOGE(TAG, "speaker init failed");
        return false;
    }
    esp_codec_dev_sample_info_t fs = { .sample_rate = SR, .channel = 2, .bits_per_sample = 16 };
    esp_codec_dev_open(s_spk, &fs);
    audio_set_max_volume();

    s_mic = bsp_audio_codec_microphone_init();
    if (!s_mic) {
        ESP_LOGE(TAG, "mic init failed");
        return false;
    }
    esp_codec_dev_set_in_gain(s_mic, 30.0f);
    if (esp_codec_dev_open(s_mic, &fs) != ESP_OK) {
        ESP_LOGE(TAG, "mic open failed");
        return false;
    }
    return true;
}

void audio_set_max_volume(void)
{
    if (s_spk) {
        esp_codec_dev_set_out_vol(s_spk, 100.0f);
        ESP_LOGI(TAG, "volume 100");
    }
}

int audio_read_mono(int16_t *dst, int frames)
{
    static int16_t tmp[512 * 2];
    int done = 0;
    while (done < frames) {
        int n = frames - done;
        if (n > 512) n = 512;
        if (!s_mic) { memset(dst + done, 0, n * 2); done += n; continue; }
        if (esp_codec_dev_read(s_mic, tmp, n * 2 * (int)sizeof(int16_t)) != ESP_OK) break;
        for (int i = 0; i < n; i++) {
            dst[done + i] = (int16_t)(((int32_t)tmp[i * 2] + (int32_t)tmp[i * 2 + 1]) / 2);
        }
        done += n;
    }
    return done;
}

void audio_play_notes(const int *freqs, int count, int note_ms, int gap_ms)
{
    int n = SR * note_ms / 1000;
    int g = SR * gap_ms / 1000;
    int16_t *buf = heap_caps_malloc((size_t)n * sizeof(int16_t), MALLOC_CAP_SPIRAM);
    int16_t *gap = heap_caps_calloc((size_t)(g > 0 ? g : 1), sizeof(int16_t), MALLOC_CAP_SPIRAM);
    if (!buf) return;

    for (int k = 0; k < count; k++) {
        for (int i = 0; i < n; i++) {
            float t = (float)i / SR;
            float env = expf(-3.0f * t) * (i < 160 ? (float)i / 160.0f : 1.0f);
            buf[i] = (int16_t)(0.55f * env * 32767.0f *
                               sinf(2.0f * 3.14159265f * (float)freqs[k] * t));
        }
        audio_play_mono(buf, n);
        if (gap) audio_play_mono(gap, g);
    }
    free(buf);
    free(gap);
}

void audio_play_mono(const int16_t *pcm, int samples)
{
    static int16_t stereo[1024 * 2];
    if (!s_spk) return;
    int done = 0;
    while (done < samples) {
        int n = samples - done;
        if (n > 1024) n = 1024;
        for (int i = 0; i < n; i++) stereo[i * 2] = stereo[i * 2 + 1] = pcm[done + i];
        esp_codec_dev_write(s_spk, stereo, n * 2 * (int)sizeof(int16_t));
        done += n;
    }
}

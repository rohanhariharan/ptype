/*
 * audio.c — the whole instrument.
 *
 * The audio task owns the clock: it asks the codec for a block of output, fills
 * it sample by sample, and advances the 16-step pattern from a sample counter.
 * That makes the groove sample-accurate instead of timer-jittery, which is the
 * difference between a toy that sounds broken and one that sounds like a drum
 * machine.
 *
 * Eight tracks, each with its own colour and a small stack of presets. Nothing
 * is a flash asset: sounds are synthesised per sample, except a preset can be
 * whatever you just recorded through the ES7210 mics (kept in PSRAM).
 */
#include "audio.h"

#include <math.h>
#include <string.h>

#include "bsp/esp-bsp.h"
#include "driver/i2s_std.h"
#include "esp_codec_dev.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

static const char *TAG = "audio";

#define SR         48000
#define INV_SR     (1.0f / (float)SR)
#define BLOCK      128
#define MAX_VOICES 16
#define TRIG_Q     32
#define PRESETS    3
#define REC_SECONDS 2
#define REC_FRAMES (SR * REC_SECONDS)

typedef enum {
    TONE, SAW, SQUARE, SNARE, NOISE, NOISE_HP, CLAP, SAMPLE,
} style_t;

typedef struct {
    style_t     style;
    float       amp, decay, dur;
    float       f0, f1, pdecay;
    float       tone;
    const char *name;
} snd_def_t;

/* [track][preset] — the sound palette behind each row's colour. */
static const snd_def_t s_defs[GB_TRACKS][PRESETS] = {
    /* kick */
    { { TONE,   1.00f,  6.5f, 0.60f,   45.0f,  150.0f, 25.0f, 0.0f, "punch"  },
      { TONE,   1.00f,  3.0f, 1.20f,   38.0f,   90.0f, 12.0f, 0.0f, "808"    },
      { SQUARE, 0.55f,  9.0f, 0.35f,   50.0f,  140.0f, 30.0f, 0.0f, "click"  } },
    /* snare */
    { { SNARE,  0.60f, 16.0f, 0.35f,  185.0f,  185.0f,  1.0f, 185.0f, "snap" },
      { SNARE,  0.65f, 30.0f, 0.18f,  240.0f,  240.0f,  1.0f, 240.0f, "tight"},
      { SNARE,  0.50f, 22.0f, 0.12f,  400.0f,  400.0f,  1.0f, 400.0f, "tick" } },
    /* hat */
    { { NOISE_HP, 0.28f, 45.0f, 0.14f, 0, 0, 1, 0, "tight" },
      { NOISE_HP, 0.30f, 12.0f, 0.50f, 0, 0, 1, 0, "open"  },
      { NOISE_HP, 0.22f, 70.0f, 0.09f, 0, 0, 1, 0, "metal" } },
    /* clap */
    { { CLAP,  0.55f, 18.0f, 0.35f, 0, 0, 1, 0, "clap" },
      { CLAP,  0.60f,  9.0f, 0.60f, 0, 0, 1, 0, "big"  },
      { CLAP,  0.45f, 35.0f, 0.12f, 0, 0, 1, 0, "tick" } },
    /* tom */
    { { TONE, 0.85f,  9.0f, 0.45f,  90.0f, 200.0f, 20.0f, 0, "low"   },
      { TONE, 0.90f,  6.0f, 0.70f,  60.0f, 130.0f, 14.0f, 0, "floor" },
      { TONE, 0.80f, 14.0f, 0.30f, 180.0f, 300.0f, 26.0f, 0, "high"  } },
    /* bass */
    { { SAW,    0.55f, 5.0f, 0.45f, 55.0f, 0, 1, 0, "a1"     },
      { SAW,    0.55f, 8.0f, 0.60f, 41.2f, 0, 1, 0, "e1"     },
      { SQUARE, 0.45f, 6.0f, 0.30f, 55.0f, 55.0f, 1, 0, "square" } },
    /* blip */
    { { SQUARE, 0.25f, 13.0f, 0.16f,  880.0f,  880.0f, 1, 0, "blip" },
      { TONE,   0.30f, 10.0f, 0.25f,  660.0f,  660.0f, 1, 0, "bell" },
      { TONE,   0.28f, 20.0f, 0.12f, 1320.0f, 1320.0f, 1, 0, "ping" } },
    /* zap */
    { { SQUARE, 0.30f, 10.0f, 0.22f,   90.0f, 1600.0f, 16.0f, 0, "laser" },
      { TONE,   0.35f,  8.0f, 0.30f,   80.0f,  900.0f, 10.0f, 0, "drop"  },
      { SQUARE, 0.28f, 14.0f, 0.25f,  200.0f, 2400.0f,  8.0f, 0, "siren" } },
};

typedef struct {
    style_t  style;
    bool     active;
    double   phase;
    float    t, dur;
    float    env, dcoef;
    float    penv, pcoef;
    float    f0, f1, tone;
    float    amp;
    float    lp;
    uint32_t rng;
    const volatile int16_t *smp;
    volatile int            smp_len;
    float    smp_pos;
} voice_t;

static voice_t s_voices[MAX_VOICES];
static int     s_next_voice;

static volatile uint16_t s_pattern[GB_TRACKS];
static volatile uint8_t  s_preset[GB_TRACKS];
static volatile int      s_kit;
static volatile bool     s_metro;
static volatile int      s_vol = 75;
static volatile float    s_bpm = 120.0f;
static volatile bool     s_playing;
static volatile int      s_step = -1;

static volatile int s_trig_head, s_trig_tail;
static volatile uint8_t s_trig_q[TRIG_Q];

/* Recorded samples live in PSRAM, one slot per track. */
static volatile int16_t *s_sample[GB_TRACKS];
static volatile int      s_sample_len[GB_TRACKS];

static volatile bool s_rec_busy;
static volatile int  s_rec_track = -1;

static esp_codec_dev_handle_t s_spk;
static esp_codec_dev_handle_t s_mic;

static inline float sine_ph(double ph)
{
    float x = (float)(ph * 2.0) - 1.0f;      /* -1..1 */
    return 4.0f * x * (1.0f - fabsf(x));    /* cheap triangle-sine */
}

static inline float noise(voice_t *v)
{
    uint32_t x = v->rng;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    v->rng = x;
    return (float)(int32_t)x * (1.0f / 2147483648.0f);
}

static voice_t *voice_alloc(void)
{
    voice_t *v = NULL;
    for (int i = 0; i < MAX_VOICES; i++) {
        voice_t *c = &s_voices[(s_next_voice + i) % MAX_VOICES];
        if (!c->active) { v = c; break; }
    }
    if (!v) v = &s_voices[s_next_voice];     /* steal round-robin */
    s_next_voice = (int)(v - s_voices) + 1;
    if (s_next_voice >= MAX_VOICES) s_next_voice = 0;

    memset(v, 0, sizeof(*v));
    v->active = true;
    v->env    = 1.0f;      /* start at full amplitude, then decay */
    v->rng    = 0x9E3779B9u ^ (uint32_t)(xTaskGetTickCount() * 2654435761u);
    return v;
}

static void click_voice(bool accent)
{
    voice_t *v = voice_alloc();
    v->style = TONE;
    v->f0 = v->f1 = accent ? 1600.0f : 1100.0f;
    v->penv  = 1.0f;
    v->pcoef = 1.0f;
    v->amp   = 0.22f;
    v->dcoef = expf(-70.0f * INV_SR);
    v->dur   = 0.05f;
}

static void voice_start(int track)
{
    int p = s_preset[track];
    bool pick_sample = false;

    if (p >= PRESETS) {
        if (s_sample[track] && s_sample_len[track] > 0) pick_sample = true;
        else p = 0;
    }

    voice_t *v = voice_alloc();

    if (pick_sample) {
        v->style   = SAMPLE;
        v->smp     = s_sample[track];
        v->smp_len = s_sample_len[track];
        v->smp_pos = 0.0f;
        v->amp     = 1.6f;          /* make up for the stereo downmix */
        v->dcoef   = 1.0f;
        v->pcoef   = 1.0f;
        v->dur     = 1e9f;
        return;
    }

    const snd_def_t *d = &s_defs[track][p];
    v->style = d->style;
    v->amp   = d->amp;
    v->dur   = d->dur;
    v->dcoef = expf(-d->decay * INV_SR);
    v->pcoef = expf(-d->pdecay * INV_SR);
    v->penv  = 1.0f;
    v->f0    = d->f0;
    v->f1    = d->f1;
    v->tone  = d->tone;
}

static float voice_next(voice_t *v)
{
    float out = 0.0f;
    float f;

    switch (v->style) {
    case TONE:
    case SQUARE:
        f = v->f0 + (v->f1 - v->f0) * v->penv;
        v->phase += f * INV_SR;
        out = (v->style == TONE)
                  ? sine_ph(v->phase)
                  : ((v->phase < 0.5) ? 1.0f : -1.0f);
        break;
    case SAW:
        v->phase += v->f0 * INV_SR;
        out = (float)(v->phase * 2.0) - 1.0f;
        v->lp += 0.10f * (out - v->lp);
        out = v->lp * 2.0f;
        break;
    case SNARE:
        v->phase += v->tone * INV_SR;
        out = noise(v) * 0.75f + sine_ph(v->phase) * 0.35f;
        break;
    case NOISE:
        out = noise(v);
        break;
    case NOISE_HP: {
        float n = noise(v);
        v->lp += 0.35f * (n - v->lp);
        out = n - v->lp;
        break;
    }
    case CLAP: {
        float n = noise(v);
        float g = (v->t < 0.028f)
                      ? ((fmodf(v->t, 0.009f) < 0.004f) ? 1.0f : 0.15f)
                      : 0.5f;
        out = n * g;
        break;
    }
    case SAMPLE: {
        int i = (int)v->smp_pos;
        if (i >= v->smp_len) { v->active = false; break; }
        out = (float)v->smp[i] * (1.0f / 32768.0f);
        v->smp_pos += 1.0f;
        break;
    }
    }

    switch (v->style) {
    case TONE: case SQUARE: case SAW: case SNARE:
        if (v->phase >= 1.0) v->phase -= 1.0;
        break;
    default:
        break;
    }

    out *= v->env * v->amp;
    v->env  *= v->dcoef;
    v->penv *= v->pcoef;
    v->t    += INV_SR;
    if (v->style == SAMPLE) {
        if (v->smp_pos >= (float)v->smp_len) v->active = false;
    } else if (v->t >= v->dur || v->env < 0.0005f) {
        v->active = false;
    }
    return out;
}

static void fire_step(int step)
{
    uint16_t bit = (uint16_t)(1u << step);
    for (int t = 0; t < GB_TRACKS; t++) {
        if (s_pattern[t] & bit) voice_start(t);
    }
}

static void drain_triggers(void)
{
    while (s_trig_tail != s_trig_head) {
        voice_start((int)s_trig_q[s_trig_tail]);
        s_trig_tail = (s_trig_tail + 1) % TRIG_Q;
    }
}

static void rec_task(void *arg)
{
    int track = (int)(intptr_t)arg;
    ESP_LOGI(TAG, "recording 2s into track %d", track);

    if (!s_mic) {
        s_mic = bsp_audio_codec_microphone_init();
        if (!s_mic) {
            ESP_LOGE(TAG, "mic init failed");
            s_rec_busy = false;
            vTaskDelete(NULL);
            return;
        }
    }

    /* The I2S RX channel is already clocked at 48 kHz stereo (duplex with the
     * speaker), so record at the same rate and skip resampling entirely. */
    esp_codec_dev_sample_info_t fs = {
        .sample_rate     = SR,
        .channel         = 2,
        .bits_per_sample = 16,
    };
    esp_codec_dev_set_in_gain(s_mic, 28.0f);
    if (esp_codec_dev_open(s_mic, &fs) != ESP_OK) {
        ESP_LOGE(TAG, "mic open failed");
        s_rec_busy = false;
        vTaskDelete(NULL);
        return;
    }

    int16_t *dst = (int16_t *)s_sample[track];
    if (!dst) {
        dst = heap_caps_malloc(REC_FRAMES * sizeof(int16_t), MALLOC_CAP_SPIRAM);
        if (!dst) {
            ESP_LOGE(TAG, "no PSRAM for sample");
            esp_codec_dev_close(s_mic);
            s_rec_busy = false;
            vTaskDelete(NULL);
            return;
        }
    }

    int16_t chunk[256 * 2];
    int got = 0;
    while (got < REC_FRAMES) {
        int n = REC_FRAMES - got;
        if (n > 256) n = 256;
        if (esp_codec_dev_read(s_mic, chunk, n * 2 * (int)sizeof(int16_t)) != 0) break;
        for (int i = 0; i < n; i++) {
            dst[got + i] = (int16_t)(((int32_t)chunk[i * 2] + (int32_t)chunk[i * 2 + 1]) / 2);
        }
        got += n;
    }

    esp_codec_dev_close(s_mic);

    s_sample_len[track] = got;
    s_sample[track]     = dst;
    s_preset[track]     = PRESETS;          /* the recorded take is a preset */
    s_rec_busy          = false;
    ESP_LOGI(TAG, "track %d holds %d frames (%.1fs)", track, got, got / (float)SR);

    audio_trigger(track);
    vTaskDelete(NULL);
}

static void audio_task(void *arg)
{
    (void)arg;
    int16_t *buf = heap_caps_malloc(BLOCK * 2 * sizeof(int16_t),
                                    MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!buf) {
        ESP_LOGE(TAG, "no buffer");
        vTaskDelete(NULL);
        return;
    }

    double step_pos = 0.0;
    int    cur = -1;
    bool   was_playing = false;

    for (;;) {
        bool   playing = s_playing;
        double inc     = (double)s_bpm * 4.0 / (60.0 * (double)SR);  /* 16th notes */

        if (playing && !was_playing) { step_pos = 1.0; cur = -1; }
        if (!playing)                { step_pos = 0.0; cur = -1; s_step = -1; }
        was_playing = playing;

        drain_triggers();

        for (int i = 0; i < BLOCK; i++) {
            if (playing) {
                step_pos += inc;
                if (step_pos >= 1.0) {
                    step_pos -= 1.0;
                    cur = (cur + 1) & (GB_STEPS - 1);
                    s_step = cur;
                    fire_step(cur);
                    if (s_metro) click_voice((cur & 3) == 0);
                }
            }

            float m = 0.0f;
            for (int v = 0; v < MAX_VOICES; v++) {
                if (s_voices[v].active) m += voice_next(&s_voices[v]);
            }
            m *= 0.7f;
            m = m / (1.0f + fabsf(m)) * 1.6f;      /* soft clip */
            if (s_rec_busy) m = 0.0f;              /* don't sample our own speaker */

            int32_t s = (int32_t)(m * 32767.0f);
            if (s >  32767) s =  32767;
            if (s < -32768) s = -32768;
            buf[i * 2] = buf[i * 2 + 1] = (int16_t)s;
        }

        if (s_spk) esp_codec_dev_write(s_spk, buf, BLOCK * 2 * sizeof(int16_t));
    }
}

bool audio_start(void)
{
    /* 48 kHz stereo on the BSP pins. The codec is opened at the same rate so
     * the ES8311 clock dividers and the I2S bit clock agree. */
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
        ESP_LOGE(TAG, "speaker codec init failed");
        return false;
    }

    esp_codec_dev_sample_info_t fs = {
        .sample_rate     = SR,
        .channel         = 2,
        .bits_per_sample = 16,
    };
    esp_codec_dev_set_out_vol(s_spk, 75.0f);
    if (esp_codec_dev_open(s_spk, &fs) != ESP_OK) {
        ESP_LOGE(TAG, "codec open failed");
        return false;
    }
    audio_set_volume(s_vol);

    xTaskCreatePinnedToCore(audio_task, "audio", 6144, NULL, 10, NULL, 1);
    return true;
}

void audio_set_playing(bool on) { s_playing = on; }
bool audio_is_playing(void)     { return s_playing; }

void audio_set_bpm(float bpm)
{
    if (bpm < 60.0f)  bpm = 60.0f;
    if (bpm > 200.0f) bpm = 200.0f;
    s_bpm = bpm;
}

float audio_get_bpm(void) { return s_bpm; }

int audio_current_step(void) { return s_step; }

bool audio_get_step(int track, int step)
{
    if (track < 0 || track >= GB_TRACKS || step < 0 || step >= GB_STEPS) return false;
    return (s_pattern[track] >> step) & 1u;
}

void audio_toggle_step(int track, int step)
{
    if (track < 0 || track >= GB_TRACKS || step < 0 || step >= GB_STEPS) return;
    s_pattern[track] ^= (uint16_t)(1u << step);
}

void audio_trigger(int track)
{
    if (track < 0 || track >= GB_TRACKS) return;
    int h  = s_trig_head;
    int nh = (h + 1) % TRIG_Q;
    if (nh == s_trig_tail) return;   /* queue full: drop, never block the UI */
    s_trig_q[h] = (uint8_t)track;
    s_trig_head = nh;
}

int audio_preset_count(int track)
{
    if (track < 0 || track >= GB_TRACKS) return 0;
    return PRESETS + ((s_sample[track] && s_sample_len[track] > 0) ? 1 : 0);
}

int audio_get_preset(int track)
{
    if (track < 0 || track >= GB_TRACKS) return 0;
    int p = s_preset[track];
    if (p >= audio_preset_count(track)) p = 0;
    return p;
}

int audio_cycle_preset(int track)
{
    int n = audio_preset_count(track);
    if (n <= 0) return 0;
    int p = (audio_get_preset(track) + 1) % n;
    s_preset[track] = (uint8_t)p;
    return p;
}

const char *audio_preset_name(int track, int preset)
{
    if (track < 0 || track >= GB_TRACKS) return "";
    if (preset >= PRESETS) return "sample";
    if (preset < 0) preset = 0;
    return s_defs[track][preset].name;
}

int audio_cycle_kit(void)
{
    int k = (s_kit + 1) % PRESETS;
    s_kit = k;
    for (int t = 0; t < GB_TRACKS; t++) s_preset[t] = (uint8_t)k;
    return k;
}

int audio_get_kit(void) { return s_kit; }

bool audio_record(int track)
{    if (track < 0 || track >= GB_TRACKS) return false;
    if (s_rec_busy) return false;

    s_rec_track = track;
    s_rec_busy  = true;
    if (xTaskCreatePinnedToCore(rec_task, "record", 4096,
                                (void *)(intptr_t)track, 5, NULL, 1) != pdPASS) {
        s_rec_busy = false;
        return false;
    }
    return true;
}

bool audio_recording(void) { return s_rec_busy; }

void audio_toggle_metronome(void) { s_metro = !s_metro; }
bool audio_metronome(void)        { return s_metro; }

void audio_set_volume(int pct)
{
    if (pct < 0)   pct = 0;
    if (pct > 100) pct = 100;
    s_vol = pct;
    if (s_spk) esp_codec_dev_set_out_vol(s_spk, pct);
}

int audio_adjust_volume(int delta)
{
    audio_set_volume(s_vol + delta);
    return s_vol;
}

int audio_get_volume(void) { return s_vol; }

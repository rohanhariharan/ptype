#pragma once

#include <stdbool.h>
#include <stdint.h>

/* Speaker + microphone at 48 kHz. Volume is pinned to maximum. */
bool audio_start(void);
void audio_set_max_volume(void);

/* Read the mics and down-mix to mono. Blocks until `frames` are ready. */
int  audio_read_mono(int16_t *dst, int frames);

/* Play 48 kHz mono s16le. Blocks for the duration of the buffer. */
void audio_play_mono(const int16_t *pcm, int samples);

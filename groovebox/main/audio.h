#pragma once

#include <stdbool.h>
#include <stdint.h>

#define GB_TRACKS 8
#define GB_STEPS  16

/* Start the I2S output and the synth/sequencer task. Returns false if the
 * codec never came up (then there is no point pretending the toy works). */
bool audio_start(void);

/* Transport / tempo. Safe to call from the LVGL thread. */
void  audio_set_playing(bool on);
bool  audio_is_playing(void);
void  audio_set_bpm(float bpm);
float audio_get_bpm(void);
int   audio_current_step(void); /* 0..15 while running, -1 while stopped */

/* Pattern: one 16-bit row per track, bit N = step N. */
bool audio_get_step(int track, int step);
void audio_toggle_step(int track, int step);

/* Audition a sound now (tapping a cell while stopped should still speak). */
void audio_trigger(int track);

/* Per-track sound presets. Every track starts with PRESETS synthesised
 * variants; recording through the mics appends one more ("sample"). */
int         audio_preset_count(int track);
int         audio_get_preset(int track);
int         audio_cycle_preset(int track);
const char *audio_preset_name(int track, int preset);

/* A kit is one preset index applied to every track at once. */
int audio_cycle_kit(void);
int audio_get_kit(void);

/* Capture REC_SECONDS from the mic into `track` and make it that track's
 * selected preset. Returns false if a recording is already running. */
bool audio_record(int track);
bool audio_recording(void);

/* A click on every quarter note, accented on the one, layered over the pattern. */
void audio_toggle_metronome(void);
bool audio_metronome(void);

/* Output volume in percent. adjust returns the new value. */
void audio_set_volume(int pct);
int  audio_adjust_volume(int delta);
int  audio_get_volume(void);

/*
 * ui.c — a 16 x 8 step grid, a transport button, a tempo and a record button.
 *
 * Deliberately no section labels and no chrome: the grid is the instrument.
 * The eight rows are told apart by colour and by ear — tapping a cell auditions
 * its sound, so the machine teaches itself.
 *
 * Interaction:
 *   tap a cell   -> place/remove a hit (and select that row for recording)
 *   hold a cell  -> cycle that row's sound preset, and show its name briefly
 *   rec          -> record two seconds of mic into the selected row
 */
#include "ui.h"

#include <stdio.h>

#include "audio.h"
#include "lvgl.h"

#define PAPER      0x12151C
#define SURFACE    0x1B212B
#define INK        0xE8EAEF
#define MUTED      0x8A93A3
#define CLEAR      0x7EE0A6
#define EMBER      0xFF6A3D

#define COLS       16
#define ROWS       8
#define CELL_W     27
#define CELL_H     42
#define GAP_X      2
#define GAP_Y      5
#define GRID_X     9
#define GRID_Y     68

static const uint32_t TRACK_COLOR[ROWS] = {
    0xFF6A3D, /* kick  */
    0xFFB03D, /* snare */
    0xFFE066, /* hat   */
    0x7EE0A6, /* clap  */
    0x4CC9F0, /* tom   */
    0x7A8CFF, /* bass  */
    0xC77DFF, /* blip  */
    0xFF7CB8, /* zap   */
};

static const char *TRACK_NAME[ROWS] = {
    "kick", "snare", "hat", "clap", "tom", "bass", "blip", "zap",
};

static lv_obj_t *s_cells[ROWS][COLS];
static lv_obj_t *s_playhead;
static lv_obj_t *s_play_btn;
static lv_obj_t *s_play_label;
static lv_obj_t *s_bpm_label;
static lv_obj_t *s_info;
static lv_obj_t *s_rec_btn;
static lv_obj_t *s_rec_label;
static lv_obj_t *s_names;
static lv_timer_t *s_info_timer;

static int  s_last_step = -2;
static int  s_selected  = 0;
static bool s_rec_armed;

static lv_obj_t *box(lv_obj_t *parent, int x, int y, int w, int h,
                     uint32_t color, int radius)
{
    lv_obj_t *o = lv_obj_create(parent);
    lv_obj_remove_style_all(o);
    lv_obj_set_pos(o, x, y);
    lv_obj_set_size(o, w, h);
    lv_obj_set_style_bg_color(o, lv_color_hex(color), 0);
    lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(o, radius, 0);
    lv_obj_clear_flag(o, LV_OBJ_FLAG_SCROLLABLE);
    lv_obj_add_flag(o, LV_OBJ_FLAG_CLICKABLE);
    return o;
}

static lv_obj_t *text(lv_obj_t *parent, const char *s, uint32_t color,
                      const lv_font_t *font)
{
    lv_obj_t *l = lv_label_create(parent);
    lv_label_set_text(l, s);
    lv_obj_set_style_text_color(l, lv_color_hex(color), 0);
    lv_obj_set_style_text_font(l, font, 0);
    return l;
}

static void paint_cell(int track, int step)
{
    bool on = audio_get_step(track, step);
    lv_obj_set_style_bg_color(s_cells[track][step],
                              lv_color_hex(on ? TRACK_COLOR[track] : SURFACE), 0);
}

static void info_clear_cb(lv_timer_t *t)
{
    (void)t;
    lv_label_set_text(s_info, "");
    s_info_timer = NULL;
}

static void show_info(const char *fmt_track, const char *fmt_preset)
{
    char buf[40];
    snprintf(buf, sizeof(buf), "%s %s", fmt_track, fmt_preset);
    lv_label_set_text(s_info, buf);
    if (s_info_timer) {
        lv_timer_reset(s_info_timer);
    } else {
        s_info_timer = lv_timer_create(info_clear_cb, 1400, NULL);
        lv_timer_set_repeat_count(s_info_timer, 1);
    }
}

static void cell_evt(lv_event_t *e)
{
    lv_obj_t *c = lv_event_get_target_obj(e);
    intptr_t id = (intptr_t)lv_obj_get_user_data(c);
    int track = (int)(id / COLS);
    int step  = (int)(id % COLS);

    s_selected = track;
    audio_toggle_step(track, step);
    paint_cell(track, step);
    audio_trigger(track);          /* hear what you just placed */
}

static void cell_long_evt(lv_event_t *e)
{
    lv_obj_t *c = lv_event_get_target_obj(e);
    intptr_t id = (intptr_t)lv_obj_get_user_data(c);
    int track = (int)(id / COLS);

    s_selected = track;
    ui_preset_next();
}

static void refresh_names(void)
{
    char buf[192];
    int off = 0;
    for (int r = 0; r < ROWS && off < (int)sizeof(buf); r++) {
        const char *n = audio_preset_name(r, audio_get_preset(r));
        off += snprintf(buf + off, sizeof(buf) - (size_t)off, "%s%s",
                        r ? ", " : "", n);
    }
    lv_label_set_text(s_names, buf);
}

void ui_preset_next(void)
{
    int p = audio_cycle_preset(s_selected);
    audio_trigger(s_selected);
    show_info(TRACK_NAME[s_selected], audio_preset_name(s_selected, p));
    refresh_names();
}

void ui_kit_next(void)
{
    audio_cycle_kit();
    for (int t = 0; t < ROWS; t++) audio_trigger(t);   /* hear the whole kit */
    refresh_names();
    lv_label_set_text(s_info, "");
}

void ui_metronome_toggle(void)
{
    audio_toggle_metronome();
    show_info("metronome", audio_metronome() ? "on" : "off");
}

void ui_transport_toggle(void)
{
    bool on = !audio_is_playing();
    audio_set_playing(on);
    lv_label_set_text(s_play_label, on ? "stop" : "play");
    lv_obj_set_style_text_color(s_play_label, lv_color_hex(on ? PAPER : INK), 0);
    lv_obj_set_style_bg_color(s_play_btn, lv_color_hex(on ? CLEAR : SURFACE), 0);
}

static void play_evt(lv_event_t *e)
{
    (void)e;
    ui_transport_toggle();
}

static void bpm_evt(lv_event_t *e)
{
    int delta = (int)(intptr_t)lv_event_get_user_data(e);
    audio_set_bpm(audio_get_bpm() + (float)delta);
    char buf[8];
    snprintf(buf, sizeof(buf), "%d", (int)(audio_get_bpm() + 0.5f));
    lv_label_set_text(s_bpm_label, buf);
}

static void vol_evt(lv_event_t *e)
{
    int delta = (int)(intptr_t)lv_event_get_user_data(e);
    int v = audio_adjust_volume(delta);
    char buf[8];
    snprintf(buf, sizeof(buf), "%d", v);
    show_info("volume", buf);
}

static void rec_evt(lv_event_t *e)
{
    (void)e;
    if (audio_recording()) return;
    if (!audio_record(s_selected)) return;

    s_rec_armed = true;
    lv_label_set_text(s_rec_label, "rec...");
    lv_obj_set_style_text_color(s_rec_label, lv_color_hex(PAPER), 0);
    lv_obj_set_style_bg_color(s_rec_btn, lv_color_hex(EMBER), 0);
}

static void rec_watch_cb(lv_timer_t *t)
{
    (void)t;
    if (!s_rec_armed) return;
    if (audio_recording()) return;

    s_rec_armed = false;
    lv_label_set_text(s_rec_label, "rec");
    lv_obj_set_style_text_color(s_rec_label, lv_color_hex(INK), 0);
    lv_obj_set_style_bg_color(s_rec_btn, lv_color_hex(SURFACE), 0);
    show_info(TRACK_NAME[s_selected], "sample");
    refresh_names();
}

static void tick_cb(lv_timer_t *t)
{
    (void)t;
    int step = audio_current_step();
    if (step == s_last_step) return;
    s_last_step = step;

    if (step < 0 || step >= COLS) {
        lv_obj_add_flag(s_playhead, LV_OBJ_FLAG_HIDDEN);
        return;
    }
    lv_obj_clear_flag(s_playhead, LV_OBJ_FLAG_HIDDEN);
    lv_obj_set_x(s_playhead, GRID_X + step * (CELL_W + GAP_X));
}

void ui_start(void)
{
    lv_obj_t *scr = lv_screen_active();
    lv_obj_set_style_bg_color(scr, lv_color_hex(PAPER), 0);
    lv_obj_clear_flag(scr, LV_OBJ_FLAG_SCROLLABLE);

    /* Transport */
    s_play_btn = box(scr, 12, 10, 76, 40, SURFACE, 8);
    lv_obj_add_event_cb(s_play_btn, play_evt, LV_EVENT_CLICKED, NULL);
    s_play_label = text(s_play_btn, "play", INK, &lv_font_montserrat_20);
    lv_obj_center(s_play_label);

    /* Transient readout: which row, which sound. */
    s_info = text(scr, "", MUTED, &lv_font_montserrat_16);
    lv_obj_set_pos(s_info, 100, 20);
    lv_obj_set_width(s_info, 186);

    /* Tempo */
    s_bpm_label = text(scr, "120", INK, &lv_font_montserrat_32);
    lv_obj_set_pos(s_bpm_label, 292, 14);

    lv_obj_t *minus = box(scr, 372, 12, 44, 36, SURFACE, 8);
    lv_obj_add_event_cb(minus, bpm_evt, LV_EVENT_CLICKED, (void *)(intptr_t)-2);
    lv_obj_t *ml = text(minus, "-", INK, &lv_font_montserrat_24);
    lv_obj_center(ml);

    lv_obj_t *plus = box(scr, 424, 12, 44, 36, SURFACE, 8);
    lv_obj_add_event_cb(plus, bpm_evt, LV_EVENT_CLICKED, (void *)(intptr_t)2);
    lv_obj_t *pl = text(plus, "+", INK, &lv_font_montserrat_24);
    lv_obj_center(pl);

    /* Step grid */
    for (int r = 0; r < ROWS; r++) {
        for (int c = 0; c < COLS; c++) {
            lv_obj_t *cell = box(scr,
                                 GRID_X + c * (CELL_W + GAP_X),
                                 GRID_Y + r * (CELL_H + GAP_Y),
                                 CELL_W, CELL_H, SURFACE, 4);
            lv_obj_set_user_data(cell, (void *)(intptr_t)(r * COLS + c));
            lv_obj_add_event_cb(cell, cell_evt, LV_EVENT_SHORT_CLICKED, NULL);
            lv_obj_add_event_cb(cell, cell_long_evt, LV_EVENT_LONG_PRESSED, NULL);
            s_cells[r][c] = cell;
        }
    }

    /* Demo beat, so the first play is a beat and not a question. */
    for (int s = 0; s < COLS; s += 4) audio_toggle_step(0, s);   /* kick   */
    audio_toggle_step(1, 4); audio_toggle_step(1, 12);           /* snare  */
    for (int s = 0; s < COLS; s += 2) audio_toggle_step(2, s);   /* hat    */
    audio_toggle_step(3, 7); audio_toggle_step(3, 15);           /* clap   */
    audio_toggle_step(4, 3); audio_toggle_step(4, 11);           /* tom    */
    audio_toggle_step(5, 0); audio_toggle_step(5, 6);
    audio_toggle_step(5, 8); audio_toggle_step(5, 14);           /* bass   */
    audio_toggle_step(6, 2); audio_toggle_step(6, 10);           /* blip   */
    audio_toggle_step(7, 15);                                    /* zap    */

    for (int r = 0; r < ROWS; r++)
        for (int c = 0; c < COLS; c++) paint_cell(r, c);

    /* Record: captures into whichever row you last touched. */
    s_rec_btn = box(scr, 12, 446, 60, 26, SURFACE, 8);
    lv_obj_add_event_cb(s_rec_btn, rec_evt, LV_EVENT_CLICKED, NULL);
    s_rec_label = text(s_rec_btn, "rec", INK, &lv_font_montserrat_14);
    lv_obj_center(s_rec_label);

    /* Output level. */
    lv_obj_t *vol_label = text(scr, "vol", MUTED, &lv_font_montserrat_12);
    lv_obj_set_pos(vol_label, 84, 453);

    lv_obj_t *vdown = box(scr, 112, 446, 26, 26, SURFACE, 8);
    lv_obj_add_event_cb(vdown, vol_evt, LV_EVENT_CLICKED, (void *)(intptr_t)-10);
    lv_obj_t *dl = text(vdown, "-", INK, &lv_font_montserrat_16);
    lv_obj_center(dl);

    lv_obj_t *vup = box(scr, 142, 446, 26, 26, SURFACE, 8);
    lv_obj_add_event_cb(vup, vol_evt, LV_EVENT_CLICKED, (void *)(intptr_t)10);
    lv_obj_t *ul = text(vup, "+", INK, &lv_font_montserrat_16);
    lv_obj_center(ul);

    /* What each colour currently sounds like, in row order. */
    s_names = text(scr, "", MUTED, &lv_font_montserrat_12);
    lv_obj_set_pos(s_names, 176, 452);
    lv_obj_set_width(s_names, 296);
    lv_label_set_long_mode(s_names, LV_LABEL_LONG_CLIP);
    refresh_names();

    /* Playhead rides above the grid. */
    s_playhead = box(scr, GRID_X, GRID_Y - 6, CELL_W, 4, INK, 2);
    lv_obj_add_flag(s_playhead, LV_OBJ_FLAG_HIDDEN);
    lv_obj_clear_flag(s_playhead, LV_OBJ_FLAG_CLICKABLE);

    lv_timer_create(tick_cb, 20, NULL);
    lv_timer_create(rec_watch_cb, 100, NULL);
}

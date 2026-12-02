#pragma once

/* Idle dashboard: clock, date, uptime stopwatch, last answer, network. */
void ui_start(void);

/* Record the answer that was just chosen (shown while idle). */
void ui_note_answer(const char *answer);

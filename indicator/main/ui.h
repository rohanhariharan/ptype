#pragma once

#include "lvgl.h"

/* Build the screen. Call with the display lock held. */
void ui_start(void);

/* Boot-time status card (network coming up). Lock held. */
void ui_status(const char *line1, const char *line2);

/* State pushed by the bridge. state: "working" | "needs" | "idle" | "error".
 * icon names one symbol: question, hardhat, terminal, book, search, pen,
 * globe, brain, list, moon, warning, plug. Lock held. */
void ui_agent(const char *state, const char *title, int elapsed_s, const char *icon);

/* Question view: text, choices, and which one is highlighted. Lock held. */
void ui_question(const char *question,
                 const char *labels[], const char *values[], int n,
                 const char *form_id, const char *field,
                 const char *session_id, const char *cb, bool multi);

void ui_question_next(void);      /* BOOT short press */
void ui_question_confirm(void);   /* BOOT long press */
void ui_answer_done(bool ok);

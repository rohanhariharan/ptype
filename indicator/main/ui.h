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

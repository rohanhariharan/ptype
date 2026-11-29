#pragma once

#include <stdbool.h>

/* Build the face and bubble. Call with the display lock held. */
void ui_start(void);

/* Text state. All take the display lock themselves. */
void ui_partial(const char *text);     /* live words while listening */
void ui_thinking(void);
void ui_reply(const char *text);
void ui_speaking(bool on);
void ui_idle(void);

/* Boot / network message. */
void ui_status(const char *line);

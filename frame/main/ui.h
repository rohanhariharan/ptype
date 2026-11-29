#pragma once

#include <stdbool.h>

#include "lvgl.h"

/* Build the frame screen. Call with the display lock held. */
void ui_start(void);

/* Two-line status shown over the frame while the network comes up. Lock held. */
void ui_status(const char *line1, const char *line2);

/* Put a decoded 480x480 RGB565 frame on the panel and hide the status. Lock held. */
void ui_set_image(const lv_image_dsc_t *dsc);

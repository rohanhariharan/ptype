#pragma once

#include <stdbool.h>

/* Start the HTTP server on port 80. In setup mode "/" is the WiFi form;
 * otherwise it is the frame's control page. */
void web_start(bool setup_mode);

/* Switch "/" between the setup form and the control page. */
void web_set_setup_mode(bool setup_mode);

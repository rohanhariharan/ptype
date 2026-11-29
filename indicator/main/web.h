#pragma once

#include <stdbool.h>

/* Start the HTTP server on port 80. In setup mode "/" is the WiFi form. */
void web_start(bool setup_mode);

/* The last state posted by the bridge, for GET /api/agent. */
const char *web_state_json(void);

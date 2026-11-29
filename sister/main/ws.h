#pragma once

#include <stdbool.h>
#include <stdint.h>

bool ws_start(const char *uri);
bool ws_connected(void);

void ws_send_start(void);
void ws_send_end(void);
void ws_send_pcm(const int16_t *pcm, int samples);

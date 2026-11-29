#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* Mount storage, scan for photos and start the slideshow worker. */
bool photos_begin(void);

int         photos_count(void);
const char *photos_name(int index);

/* Queue a photo for decoding onto the panel (non-blocking). */
void photos_request(const char *name);
void photos_next(void);

/* Web side: raw JPEG bytes in, file on disk. */
bool photos_save(const char *name, const uint8_t *data, size_t len);
bool photos_remove(const char *name);

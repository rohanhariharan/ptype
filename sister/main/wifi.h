#pragma once

#include <stdbool.h>
#include <stddef.h>

/* Credentials live in NVS so a rebuild never re-asks. */
bool wifi_load(char *ssid, size_t ssid_len, char *pass, size_t pass_len);
void wifi_save(const char *ssid, const char *pass);

/* Join a network and wait for an address. Starts mDNS ("box.local") on
 * success. Returns false on timeout. */
bool wifi_connect(const char *ssid, const char *pass, int timeout_ms);

/* First-boot setup access point. Returns true if it came up. */
bool wifi_start_ap(char *ip_out, size_t ip_len);

bool wifi_is_connected(void);

const char *wifi_ssid(void);
bool wifi_ip(char *out, size_t n);

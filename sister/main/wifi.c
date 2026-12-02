#include "wifi.h"

#include <string.h>
#include <stdio.h>

#include "esp_event.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "mdns.h"
#include "nvs.h"

static const char *TAG = "wifi";

#define NS        "net"
#define GOT_IP    BIT0
#define FAILED    BIT1
#define MAX_TRIES 8

static EventGroupHandle_t s_ev;
static esp_netif_t       *s_ap_netif;
static esp_netif_t       *s_sta_netif;
static char               s_ssid[33];
static int                s_retry;
static bool               s_inited;
static volatile bool      s_connected;

static void mdns_start(void)
{
    if (mdns_init() != ESP_OK) {
        ESP_LOGW(TAG, "mdns init failed");
        return;
    }
    mdns_hostname_set("getrohan");
    mdns_instance_name_set("Dot frame");
    mdns_service_add(NULL, "_http", "_tcp", 80, NULL, 0);
    ESP_LOGI(TAG, "answering at http://box.local");
}

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    if (base == WIFI_EVENT && id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) {
        s_connected = false;
        if (++s_retry <= MAX_TRIES) {
            ESP_LOGW(TAG, "retrying (%d/%d)", s_retry, MAX_TRIES);
            esp_wifi_connect();
        } else {
            xEventGroupSetBits(s_ev, FAILED);
        }
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t *e = (ip_event_got_ip_t *)data;
        ESP_LOGI(TAG, "got ip " IPSTR, IP2STR(&e->ip_info.ip));
        s_retry     = 0;
        s_connected = true;
        xEventGroupSetBits(s_ev, GOT_IP);
        mdns_start();
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_AP_STACONNECTED) {
        wifi_event_ap_staconnected_t *e = (wifi_event_ap_staconnected_t *)data;
        ESP_LOGI(TAG, "client joined " MACSTR, MAC2STR(e->mac));
    } else if (base == WIFI_EVENT && id == WIFI_EVENT_AP_STADISCONNECTED) {
        wifi_event_ap_stadisconnected_t *e = (wifi_event_ap_stadisconnected_t *)data;
        ESP_LOGI(TAG, "client left " MACSTR, MAC2STR(e->mac));
    }
}

static void net_init(void)
{
    if (s_inited) return;

    esp_netif_init();
    esp_event_loop_create_default();
    s_sta_netif = esp_netif_create_default_wifi_sta();
    s_ap_netif = esp_netif_create_default_wifi_ap();

    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    esp_wifi_init(&cfg);
    esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event, NULL, NULL);
    esp_event_handler_instance_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event, NULL, NULL);

    s_ev     = xEventGroupCreate();
    s_inited = true;
}

bool wifi_load(char *ssid, size_t ssid_len, char *pass, size_t pass_len)
{
    nvs_handle_t h;
    if (nvs_open(NS, NVS_READONLY, &h) != ESP_OK) return false;

    size_t n = ssid_len;
    esp_err_t e1 = nvs_get_str(h, "ssid", ssid, &n);
    n = pass_len;
    esp_err_t e2 = nvs_get_str(h, "pass", pass, &n);
    nvs_close(h);
    return e1 == ESP_OK && e2 == ESP_OK && ssid[0] != '\0';
}

void wifi_save(const char *ssid, const char *pass)
{
    nvs_handle_t h;
    if (nvs_open(NS, NVS_READWRITE, &h) != ESP_OK) return;
    nvs_set_str(h, "ssid", ssid);
    nvs_set_str(h, "pass", pass);
    nvs_commit(h);
    nvs_close(h);
}

bool wifi_connect(const char *ssid, const char *pass, int timeout_ms)
{
    net_init();
    s_retry = 0;
    xEventGroupClearBits(s_ev, GOT_IP | FAILED);

    strncpy(s_ssid, ssid, sizeof(s_ssid) - 1);
    s_ssid[sizeof(s_ssid) - 1] = 0;

    wifi_config_t wc = { 0 };
    strncpy((char *)wc.sta.ssid, ssid, sizeof(wc.sta.ssid) - 1);
    strncpy((char *)wc.sta.password, pass, sizeof(wc.sta.password) - 1);
    wc.sta.threshold.authmode = (pass[0] != '\0') ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wc));
    ESP_ERROR_CHECK(esp_wifi_start());

    EventBits_t bits = xEventGroupWaitBits(s_ev, GOT_IP | FAILED, pdFALSE, pdFALSE,
                                           pdMS_TO_TICKS(timeout_ms));
    return (bits & GOT_IP) != 0;
}

bool wifi_start_ap(char *ip_out, size_t ip_len)
{
    net_init();
    s_connected = false;

    wifi_config_t ac = { 0 };
    strcpy((char *)ac.ap.ssid, "box-setup");
    ac.ap.ssid_len       = strlen("box-setup");
    ac.ap.channel        = 6;
    ac.ap.max_connection = 4;
    ac.ap.authmode       = WIFI_AUTH_OPEN;

    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_AP));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_AP, &ac));
    ESP_ERROR_CHECK(esp_wifi_start());

    /* Pin the address and make sure the DHCP server is actually serving. A
     * client that never gets a lease just sits on 169.254.x.x and no page
     * ever loads, which looks exactly like a dead server. */
    esp_netif_ip_info_t addr = { 0 };
    esp_netif_set_ip4_addr(&addr.ip,      192, 168, 4, 1);
    esp_netif_set_ip4_addr(&addr.gw,      192, 168, 4, 1);
    esp_netif_set_ip4_addr(&addr.netmask, 255, 255, 255, 0);
    esp_netif_dhcps_stop(s_ap_netif);
    esp_netif_set_ip_info(s_ap_netif, &addr);
    esp_netif_dhcps_start(s_ap_netif);

    esp_netif_ip_info_t ip = { 0 };
    if (s_ap_netif && esp_netif_get_ip_info(s_ap_netif, &ip) == ESP_OK && ip_out) {
        snprintf(ip_out, ip_len, IPSTR, IP2STR(&ip.ip));
    }
    ESP_LOGI(TAG, "setup AP 'box-setup' up at %s", ip_out ? ip_out : "?");
    return true;
}

bool wifi_is_connected(void) { return s_connected; }

const char *wifi_ssid(void) { return s_ssid; }

bool wifi_ip(char *out, size_t n)
{
    esp_netif_ip_info_t ip = { 0 };
    if (!s_sta_netif || !s_connected) return false;
    if (esp_netif_get_ip_info(s_sta_netif, &ip) != ESP_OK) return false;
    snprintf(out, n, IPSTR, IP2STR(&ip.ip));
    return true;
}

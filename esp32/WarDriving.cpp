/**
 * @file WarDriving.cpp
 * @brief ESP32 wardriving sniffer — passive 802.11 capture + active scan.
 *
 * Captures 802.11 management frames (beacons, probe requests/responses) in
 * promiscuous mode while hopping across channels, merges the results with a
 * periodic active scan, and streams WiGLE-compatible CSV over the serial port.
 *
 * Requires only the ESP32 (no GPS, no SD). GPS coordinates and wall-clock time
 * are intentionally left empty/session-relative; a host-side companion script
 * can backfill them.
 *
 * Framework: ESP32 Arduino core 2.x (PlatformIO or Arduino IDE).
 *
 * Build-time overrides (pass with -D in PlatformIO):
 *   SERIAL_BAUD        Serial baud rate
 *   CHANNEL_START      First channel to hop through (1)
 *   CHANNEL_END        Last channel (13; 14 is Japan-only)
 *   CHANNEL_DWELL_MS   Milliseconds spent on each channel
 *   PERIODIC_SCAN_MS   Interval of the reinforcement active scan
 *   MAX_NETS           Max networks kept in the in-memory DB
 *   RING_SZ            Size of the Rx packet ring buffer
 *
 * CLI output contract:
 *   - Data lines are raw WiGLE CSV (11 fields), always clean and pipeable.
 *   - Every human/informational line is prefixed with "# " (log style), so
 *     `grep -v '^#'` yields pure CSV.
 *
 * Serial commands (short or long form):
 *   h|header   reprint the CSV header
 *   d|dump     dump the in-memory DB as raw CSV
 *   p|pretty   pretty CLI table of the DB
 *   c|clear    clear the in-memory DB
 *   ?|help     print usage
 */
#include <Arduino.h>
#include "WiFi.h"
#include "esp_wifi.h"
#include <string.h>

// ============================ Configuration ============================
#define WARDRIVE_VERSION "1.1.0"

#ifndef SERIAL_BAUD
#define SERIAL_BAUD 115200
#endif
#ifndef CHANNEL_START
#define CHANNEL_START 1
#endif
#ifndef CHANNEL_END
#define CHANNEL_END 13
#endif
#ifndef CHANNEL_DWELL_MS
#define CHANNEL_DWELL_MS 400
#endif
#ifndef PERIODIC_SCAN_MS
#define PERIODIC_SCAN_MS 15000
#endif
#ifndef MAX_NETS
#define MAX_NETS 200
#endif
#ifndef RING_SZ
#define RING_SZ 96
#endif

// Macro stringify, used by the boot banner.
#ifndef STR
#define STR_(x) #x
#define STR(x) STR_(x)
#endif

// ============================ Data types ============================
// Auth flags derived from the Information Elements (AKM suites).
enum {
  AKM_PSK   = 0x01,  // PSK / FT-PSK / PSK-SHA256
  AKM_8021X = 0x02,  // 802.1X / FT / SHA256 (enterprise)
  AKM_SAE   = 0x04,  // SAE (WPA3 personal)
  AKM_OWE   = 0x08,  // OWE (Enhanced Open)
  AKM_WPA1  = 0x10,  // WPA1 vendor IE present
  AKM_RSN   = 0x20   // RSN IE present (WPA2/WPA3 family)
};

/**
 * Pre-parsed packet handed from the WiFi task to the loop task.
 */
struct RxPkt {
  uint8_t  bssid[6];  // AP BSSID (not used for probe requests)
  char     ssid[33];  // SSID carried by the frame (may be empty)
  int8_t   rssi;      // signal strength (dBm)
  uint8_t  channel;   // channel the frame arrived on
  uint8_t  kind;      // 1 = beacon, 2 = probe request, 3 = probe response
  uint8_t  akm;       // AKM_* bitmask
  bool     privacy;   // Privacy bit from the capability field
  uint32_t ms;        // millis() at reception time
};

/**
 * Single entry of the in-memory network database.
 */
struct NetInfo {
  uint8_t  mac[6];      // AP BSSID (deduplication key)
  char     ssid[33];
  uint8_t  channel;
  int8_t   rssi;        // strongest RSSI observed
  char     auth[16];    // OPN | WEP | WPA | WPA2 | WPA2-ENT | WPA3 | WPA3-ENT | OWE
  bool     hidden;      // beacon had an empty SSID element
  uint32_t first_seen;  // millis()
  uint32_t last_seen;   // millis()
  uint32_t pkts;        // frames seen for this BSSID
  uint8_t  akm;         // AKM_* bitmask of the AP
};

// ============================ Global state ============================
NetInfo nets[MAX_NETS];
uint16_t netCount = 0;

// Ring buffer: producer = WiFi task (sniffer callback), consumer = loop().
RxPkt ring[RING_SZ];
volatile uint16_t ringW = 0, ringR = 0;
portMUX_TYPE ringMux = portMUX_INITIALIZER_UNLOCKED;
uint32_t ringDropped = 0;   // frames dropped because the ring was full

uint8_t currentChannel = CHANNEL_START;

// Minimal line-buffer for the serial command interface.
static char cmdLine[16];
static uint8_t cmdLen = 0;

// ============================ Ring buffer ============================
/** Push a packet onto the ring. Never call from the loop task. */
static bool ringPush(const RxPkt &p) {
  portENTER_CRITICAL(&ringMux);
  uint16_t next = (ringW + 1) % RING_SZ;
  if (next == ringR) {          // full
    ringDropped++;
    portEXIT_CRITICAL(&ringMux);
    return false;
  }
  ring[ringW] = p;
  ringW = next;
  portEXIT_CRITICAL(&ringMux);
  return true;
}

/** Pop a packet from the ring. Returns false when empty. */
static bool ringPop(RxPkt &p) {
  portENTER_CRITICAL(&ringMux);
  if (ringR == ringW) {
    portEXIT_CRITICAL(&ringMux);
    return false;
  }
  p = ring[ringR];
  ringR = (ringR + 1) % RING_SZ;
  portEXIT_CRITICAL(&ringMux);
  return true;
}

// ============================ Sniffer callback ============================
/**
 * Promiscuous mode RX callback, runs on the WiFi task.
 * Only parses the frame and pushes it to the ring: no Serial access,
 * no DB access, no allocation.
 */
static void sniffer(void *buf, wifi_promiscuous_pkt_type_t type) {
  (void)type;
  wifi_promiscuous_pkt_t *pkt = (wifi_promiscuous_pkt_t *)buf;
  const uint16_t len = pkt->rx_ctrl.sig_len;
  if (len < 24) return;
  const uint8_t *f = (const uint8_t *)pkt->payload;

  // Frame control: type 0 = management; subtypes beacon(8), probe req(4), resp(5).
  uint16_t fc = (uint16_t)f[0] | ((uint16_t)f[1] << 8);
  if (((fc >> 2) & 0x3) != 0) return;   // management frames only
  uint8_t sub = (fc >> 4) & 0xF;
  if (sub != 8 && sub != 4 && sub != 5) return;

  RxPkt rx;
  memset(&rx, 0, sizeof(rx));
  rx.rssi    = pkt->rx_ctrl.rssi;
  rx.channel = pkt->rx_ctrl.channel;
  rx.ms      = millis();
  rx.kind    = (sub == 8) ? 1 : (sub == 4) ? 2 : 3;

  // BSSID: addr3 for beacon/probe responses; fall back to addr2 if zero.
  memcpy(rx.bssid, &f[16], 6);
  bool zero = true;
  for (int i = 0; i < 6; i++) if (rx.bssid[i] != 0) { zero = false; break; }
  if (zero) memcpy(rx.bssid, &f[10], 6);

  // Probe requests have no fixed body header; they start with tags directly.
  uint16_t tagsStart;
  if (rx.kind == 2) {
    tagsStart = 24;
  } else {
    if (len < 36) return;                    // need the capability field
    uint16_t cap = (uint16_t)f[34] | ((uint16_t)f[35] << 8);
    rx.privacy = (cap & 0x10) != 0;
    tagsStart = 36;
  }

  // Walk the Information Elements.
  for (uint16_t i = tagsStart; i + 2 <= len; ) {
    uint8_t id = f[i];
    uint8_t tlen = f[i + 1];
    if ((uint16_t)i + 2 + tlen > len) break;
    const uint8_t *v = &f[i + 2];

    if (id == 0) {                           // SSID element
      if (tlen > 0 && tlen <= 32) {
        memcpy(rx.ssid, v, tlen);
        rx.ssid[tlen] = '\0';
      }
      // tlen == 0 in a beacon => hidden network (name withheld).
    } else if (id == 48) {                   // RSN IE (WPA2 / WPA3 / OWE)
      rx.akm |= AKM_RSN;
      if (tlen >= 8) {
        uint16_t pc = (uint16_t)v[6] | ((uint16_t)v[7] << 8);  // pairwise suite count
        uint16_t aoff = 8 + 4 * pc;                             // AKM list offset
        if (tlen >= aoff + 2) {
          uint16_t ac = (uint16_t)v[aoff] | ((uint16_t)v[aoff + 1] << 8);
          for (uint16_t k = 0; k < ac; k++) {
            uint16_t o = aoff + 2 + 4 * k;
            if (o + 4 > tlen) break;
            if (v[o] == 0x00 && v[o + 1] == 0x0f && v[o + 2] == 0xac) {  // OUI 00:0f:ac
              switch (v[o + 3]) {
                case 1: case 3: case 5: rx.akm |= AKM_8021X; break;
                case 2: case 4: case 6: rx.akm |= AKM_PSK;   break;
                case 8: case 9:         rx.akm |= AKM_SAE;   break;
                case 11: case 12:       rx.akm |= AKM_OWE;   break;
                default: break;
              }
            }
          }
        }
      }
    } else if (id == 221) {                  // Vendor IE — WPA1 (OUI 00:50:f2, type 1)
      if (tlen >= 4 && v[0] == 0x00 && v[1] == 0x50 && v[2] == 0xf2 && v[3] == 0x01) {
        rx.akm |= AKM_WPA1;
      }
    }

    i += 2 + tlen;
  }

  ringPush(rx);
}

// ============================ Helpers ============================
/** Format a MAC address into a "AA:BB:CC:DD:EE:FF" buffer. */
static void macToString(const uint8_t *mac, char *out, size_t sz) {
  snprintf(out, sz, "%02X:%02X:%02X:%02X:%02X:%02X",
           mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
}

/** Print a MAC address directly to Serial. */
static void printMac(const uint8_t *mac) {
  char buf[18];
  macToString(mac, buf, sizeof(buf));
  Serial.print(buf);
}

// ============================ Network database ============================
/** Linear search by BSSID. Returns index or -1. */
static int findNet(const uint8_t *mac) {
  for (int i = 0; i < netCount; i++) {
    if (memcmp(nets[i].mac, mac, 6) == 0) return i;
  }
  return -1;
}

/** Derive a WiGLE-style auth mode from the AKM bitmask + privacy bit. */
static const char *deriveAuth(const RxPkt &rx) {
  uint8_t a = rx.akm;
  if (a & AKM_OWE)   return "OWE";
  if (a & AKM_SAE)   return (a & AKM_8021X) ? "WPA3-ENT" : "WPA3";
  if (a & AKM_8021X) return "WPA2-ENT";
  if (a & AKM_PSK)   return "WPA2";
  if (a & AKM_WPA1)  return "WPA";
  if (a & AKM_RSN)   return "WPA2";
  return rx.privacy ? "WEP" : "OPN";
}

/**
 * Raw WiGLE CSV line. FirstSeen = seconds since boot (no GPS/RTC yet);
 * coordinates left empty because there is no GPS.
 */
void printNetLine(const NetInfo &n) {
  printMac(n.mac);
  Serial.print(',');
  Serial.print(n.ssid[0] ? n.ssid : "");   // unrevealed hidden net -> empty field
  Serial.print(',');
  Serial.print(n.auth);
  Serial.print(',');
  Serial.print(n.first_seen / 1000);
  Serial.print(',');
  Serial.print(n.channel);
  Serial.print(',');
  Serial.print(n.rssi);
  Serial.print(",,0,0,WiFi\n");            // lat, lon empty; alt 0; acc 0
}

/** Reprint the WiGLE CSV header. */
static void printHeader() {
  Serial.println("MAC,SSID,AuthMode,FirstSeen,Channel,RSSI,"
                 "CurrentLatitude,CurrentLongitude,AltitudeMeters,"
                 "AccuracyMeters,Type");
}

/** Dump the DB as raw CSV (pipe-friendly). */
void printDB() {
  Serial.print("# [DB] ");
  Serial.print(netCount);
  Serial.println(" networks\n");
  for (int i = 0; i < netCount; i++) {
    printNetLine(nets[i]);
  }
}

/** Dump the DB as a fixed-width CLI table. */
void printPretty() {
  Serial.print("# [DB] ");
  Serial.print(netCount);
  Serial.println(" networks");
  Serial.println("# SSID                 MAC                AUTH      CH  RSSI   PKTS  FLAG");
  for (int i = 0; i < netCount; i++) {
    const NetInfo &n = nets[i];
    char mac[18];
    macToString(n.mac, mac, sizeof(mac));
    char ssid[21];
    snprintf(ssid, sizeof(ssid), "%-20.20s", n.ssid[0] ? n.ssid : "<sin SSID>");
    char buf[96];
    snprintf(buf, sizeof(buf), "# %s %-17s %-8s %3u %5d %6u%s",
             ssid, mac, n.auth, n.channel, n.rssi, n.pkts,
             n.hidden ? "  *OCULTA" : "");
    Serial.println(buf);
  }
}

// ============================ Packet processing ============================
/**
 * Merge a captured frame into the DB.
 * Probe requests are treated specially (they leak hidden SSIDs) and never
 * create entries, since the transmitter is a client, not an AP.
 */
void processPacket(const RxPkt &rx) {
  if (rx.kind == 2) {
    // Heuristic: if a client probes for an SSID and exactly one hidden,
    // unnamed network exists on that same channel, reveal it.
    if (rx.ssid[0]) {
      int match = -1, cnt = 0;
      for (int i = 0; i < netCount; i++) {
        if (nets[i].hidden && nets[i].ssid[0] == '\0' && nets[i].channel == rx.channel) {
          match = i; cnt++;
        }
      }
      if (cnt == 1 && match >= 0) {
        strncpy(nets[match].ssid, rx.ssid, 32);
        nets[match].ssid[32] = '\0';
        nets[match].hidden = false;
        nets[match].last_seen = rx.ms;
        Serial.print("# [!] hidden SSID revealed: ");
        Serial.print(nets[match].ssid);
        Serial.print(" (ch ");
        Serial.print(nets[match].channel);
        Serial.println(")");
        printNetLine(nets[match]);
      }
    }
    return;
  }

  int idx = findNet(rx.bssid);
  if (idx < 0) {
    if (netCount >= MAX_NETS) return;        // DB full: drop quietly
    NetInfo &n = nets[netCount++];
    memcpy(n.mac, rx.bssid, 6);
    if (rx.ssid[0]) strncpy(n.ssid, rx.ssid, 32);
    n.channel    = rx.channel;
    n.rssi       = rx.rssi;
    strncpy(n.auth, deriveAuth(rx), 15);
    n.hidden     = (n.ssid[0] == '\0');
    n.first_seen = rx.ms;
    n.last_seen  = rx.ms;
    n.pkts       = 1;
    n.akm        = rx.akm;
    Serial.println("# [+] network discovered (passive)");
    printNetLine(n);
  } else {
    NetInfo &n = nets[idx];
    n.last_seen = rx.ms;
    n.pkts++;
    if (rx.rssi > n.rssi) n.rssi = rx.rssi;
    // Fill a missing name when one arrives (e.g. probe response).
    if (rx.ssid[0] && !n.ssid[0]) {
      strncpy(n.ssid, rx.ssid, 32);
      n.ssid[32] = '\0';
      if (n.hidden) {
        n.hidden = false;
        Serial.print("# [!] SSID learned for ");
        printMac(n.mac);
        Serial.print(": ");
        Serial.println(n.ssid);
        printNetLine(n);
      }
    }
    // Upgrade auth when the passive capture lacked an RSN IE but
    // a later frame carries one.
    if ((n.akm & (AKM_RSN | AKM_WPA1)) == 0 && (rx.akm & AKM_RSN)) {
      n.akm = rx.akm;
      strncpy(n.auth, deriveAuth(rx), 15);
    }
  }
}

// ============================ Active scan (reinforcement) ============================
/** Map a wifi_auth_mode_t value (stable IDF enum) to a WiGLE auth string. */
static const char *scanAuthToString(int mode) {
  switch (mode) {
    case 0:  return "OPN";
    case 1:  return "WPA";
    case 2:  return "WPA2";
    case 3:  return "WPA2";        // WPA/WPA2 mixed
    case 4:  return "WPA2-ENT";
    case 5:  return "WPA3";
    case 6:  return "WPA3";        // WPA2/WPA3 mixed
    case 7:  return "WPA3-ENT";
    case 8:  return "WPA3-ENT";
    case 9:  return "OWE";
    case 10: return "OWE";
    default: return "?";
  }
}

/**
 * Periodic active scan merged into the DB.
 * The radio is shared: promiscuous mode is disabled before the scan and
 * re-enabled afterwards, restoring the current channel.
 */
void runPeriodicScan() {
  esp_wifi_set_promiscuous(false);
  delay(80);

  int n = WiFi.scanNetworks(false, true);    // synchronous + show_hidden
  for (int i = 0; i < n; i++) {
    const uint8_t *b = WiFi.BSSID(i);
    if (!b) continue;
    uint8_t mac[6];
    memcpy(mac, b, 6);
    String ssid  = WiFi.SSID(i);
    int chan     = WiFi.channel(i);
    int8_t rssi  = WiFi.RSSI(i);
    const char *sa = scanAuthToString((int)WiFi.encryptionType(i));

    int idx = findNet(mac);
    if (idx < 0) {
      if (netCount >= MAX_NETS) continue;
      NetInfo &nn = nets[netCount++];
      memcpy(nn.mac, mac, 6);
      if (ssid.length() > 0 && (size_t)ssid.length() <= 32) {
        strncpy(nn.ssid, ssid.c_str(), 32);
        nn.ssid[32] = '\0';
      }
      nn.channel    = chan;
      nn.rssi       = rssi;
      strncpy(nn.auth, sa, 15);
      nn.hidden     = (ssid.length() == 0);
      nn.first_seen = millis();
      nn.last_seen  = millis();
      nn.pkts       = 1;
      Serial.println("# [+] network discovered (active scan)");
      printNetLine(nn);
    } else {
      NetInfo &nn = nets[idx];
      nn.last_seen = millis();
      if (rssi > nn.rssi) nn.rssi = rssi;
      if (ssid.length() > 0 && !nn.ssid[0]) {
        strncpy(nn.ssid, ssid.c_str(), 32);
        nn.ssid[32] = '\0';
        nn.hidden   = false;
      }
      // The active scan differentiates PSK vs Enterprise vs WPA3/OWE well:
      // prefer it whenever it reports something other than open/unknown.
      if (strcmp(sa, "?") != 0 && strcmp(sa, "OPN") != 0) {
        strncpy(nn.auth, sa, 15);
      }
    }
  }
  WiFi.scanDelete();

  esp_wifi_set_promiscuous(true);
  esp_wifi_set_channel(currentChannel, WIFI_SECOND_CHAN_NONE);
  delay(20);
}

// ============================ Channel hopping ============================
/** Advance to the next configured channel (wrapping around). */
void hopChannel() {
  currentChannel++;
  if (currentChannel > CHANNEL_END) currentChannel = CHANNEL_START;
  esp_wifi_set_channel(currentChannel, WIFI_SECOND_CHAN_NONE);
}

// ============================ Serial command interface ============================
/** Print usage to the serial console. */
static void printUsage() {
  Serial.println("# usage:");
  Serial.println("#   h|header  print the WiGLE CSV header");
  Serial.println("#   d|dump    dump the DB as raw CSV");
  Serial.println("#   p|pretty  pretty CLI table of the DB");
  Serial.println("#   c|clear   clear the in-memory DB");
  Serial.println("#   ?|help    this help");
}

/** Dispatch a full command line (short or long form). */
static void handleCommand(const char *cmd) {
  if (!strcmp(cmd, "h") || !strcmp(cmd, "header")) {
    printHeader();
  } else if (!strcmp(cmd, "d") || !strcmp(cmd, "dump")) {
    printDB();
  } else if (!strcmp(cmd, "p") || !strcmp(cmd, "pretty")) {
    printPretty();
  } else if (!strcmp(cmd, "c") || !strcmp(cmd, "clear")) {
    netCount = 0;
    Serial.println("# [DB] cleared");
  } else if (!strcmp(cmd, "?") || !strcmp(cmd, "help")) {
    printUsage();
  } else {
    Serial.print("# unknown command: ");
    Serial.println(cmd);
    printUsage();
  }
}

// ============================ setup / loop ============================
void setup() {
  delay(300);
  Serial.begin(SERIAL_BAUD);
  delay(200);

  // Boot banner (informational lines are '#'-prefixed; the CSV header that
  // follows is raw data).
  Serial.println();
  Serial.print("# WarDriving v");
  Serial.print(WARDRIVE_VERSION);
  Serial.println(" — ESP32 wardriving sniffer");
  Serial.print("# channels [" STR(CHANNEL_START) "-" STR(CHANNEL_END)
               "] | dwell " STR(CHANNEL_DWELL_MS) " ms | active scan every "
               STR(PERIODIC_SCAN_MS) " ms");
  Serial.println();
  Serial.println("# type '?' for usage. Data lines below are WiGLE CSV.");
  printHeader();

  WiFi.mode(WIFI_STA);
  WiFi.disconnect();
  delay(100);

  esp_err_t e1 = esp_wifi_set_promiscuous(true);
  esp_err_t e2 = esp_wifi_set_promiscuous_rx_cb(&sniffer);
  esp_wifi_set_channel(CHANNEL_START, WIFI_SECOND_CHAN_NONE);

  if (e1 != ESP_OK || e2 != ESP_OK) {
    Serial.print("# [ERR] failed to enable promiscuous mode: ");
    Serial.print((int)e1);
    Serial.print(" / ");
    Serial.println((int)e2);
  }
}

void loop() {
  uint32_t now = millis();
  static uint32_t lastHop = 0, lastScan = 0, lastSummary = 0;

  // Drain the ring: process captured frames.
  RxPkt rx;
  while (ringPop(rx)) processPacket(rx);

  // Rotate the channel.
  if (now - lastHop >= CHANNEL_DWELL_MS) {
    hopChannel();
    lastHop = now;
  }

  // Periodic reinforcement scan.
  if (now - lastScan >= PERIODIC_SCAN_MS) {
    lastScan = now;
    runPeriodicScan();
  }

  // Periodic status line.
  if (now - lastSummary >= 30000) {
    lastSummary = now;
    int hidden = 0;
    for (int i = 0; i < netCount; i++) if (nets[i].hidden) hidden++;
    Serial.print("# [STATS] uptime=");
    Serial.print(now / 1000);
    Serial.print("s nets=");
    Serial.print(netCount);
    Serial.print(" hidden=");
    Serial.print(hidden);
    Serial.print(" ring_dropped=");
    Serial.println(ringDropped);
  }

  // Serial command line reader (accumulates until newline).
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (cmdLen > 0) {
        cmdLine[cmdLen] = '\0';
        handleCommand(cmdLine);
        cmdLen = 0;
      }
    } else if (cmdLen < sizeof(cmdLine) - 1) {
      cmdLine[cmdLen++] = c;
    }
  }
}
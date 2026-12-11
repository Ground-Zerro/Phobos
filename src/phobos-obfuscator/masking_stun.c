#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include "wg-obfuscator.h"
#include "masking.h"
#include "masking_stun.h"
#include "obfuscation.h"
#include "runtime.h"

#define STUN_UNBOUND_REPLIES_PER_SEC 50

static uint32_t crc32_table[256];
static volatile int crc32_table_initialized = 0;

static inline void init_crc32_table(void) {
    if (crc32_table_initialized) return;
    for (uint32_t i = 0; i < 256; i++) {
        uint32_t crc = i;
        for (int j = 0; j < 8; j++) {
            crc = (crc >> 1) ^ (0xEDB88320u & (-(int)(crc & 1)));
        }
        crc32_table[i] = crc;
    }
    crc32_table_initialized = 1;
}

int stun_check_magic(const uint8_t *buf, size_t len) {
    if (!buf || len < 8) return 0;
    return !memcmp(buf + 4, COOKIE_BE, 4);
}

uint16_t stun_peek_type(const uint8_t *buf){
    return (buf[0] << 8) | buf[1];
}

static int stun_write_header(uint8_t *b, uint16_t type, uint16_t mlen, const uint8_t txid[12]) {
    b[0] = type >> 8;
    b[1] = type & 0xFF;
    b[2] = mlen >> 8;
    b[3] = mlen & 0xFF;
    memcpy(b + 4, COOKIE_BE, 4);
    memcpy(b + 8, txid, 12);
    return 20;
}

static int stun_attr_xor_mapped_addr(uint8_t *b, const struct sockaddr_in *src) {
    // type,len
    b[0] = STUN_ATTR_XORMAPPED >> 8;
    b[1] = STUN_ATTR_XORMAPPED & 0xFF;
    b[2] = 0;
    b[3] = 8; // len=8 (family + port + addr)
    b[4] = 0;
    b[5] = 0x01; // family IPv4
    memcpy(b + 6, &src->sin_port, 2);        // network-order bytes
    ((uint8_t*)b)[6] ^= COOKIE_BE[0];
    ((uint8_t*)b)[7] ^= COOKIE_BE[1];
    memcpy(b + 8, &src->sin_addr.s_addr, 4); // network-order bytes
    ((uint8_t*)b)[8]  ^= COOKIE_BE[0];
    ((uint8_t*)b)[9]  ^= COOKIE_BE[1];
    ((uint8_t*)b)[10] ^= COOKIE_BE[2];
    ((uint8_t*)b)[11] ^= COOKIE_BE[3];
    return 12; // 4 hdr + 8 val
}

static uint32_t crc32(const uint8_t *p, size_t n) {
    if (!crc32_table_initialized) init_crc32_table();

    uint32_t crc = ~0u;
    for(size_t i = 0; i < n; i++){
        crc = crc32_table[(crc ^ p[i]) & 0xFF] ^ (crc >> 8);
    }
    return ~crc;
}

static int stun_attr_fingerprint(uint8_t *pkt, size_t cur_len) {
    uint8_t *b = pkt + cur_len;
    b[0] = STUN_ATTR_FINGERPR >> 8;
    b[1] = STUN_ATTR_FINGERPR & 0xFF;
    b[2] = 0;
    b[3] = 4;
    uint32_t fp = htonl(crc32(pkt, cur_len) ^ 0x5354554eu);
    memcpy(b + 4, &fp, 4);
    return 8; // 4 hdr + 4 val
}

static int stun_build_binding_request(uint8_t *out) {
    uint8_t txid[12];
    fast_rand_bytes(txid, 12);
    stun_write_header(out, STUN_BINDING_REQ, 0, txid);
    size_t mlen = 0;
    mlen += stun_attr_fingerprint(out, 20 + mlen);
    out[2] = (mlen >> 8) & 0xFF;
    out[3] = mlen & 0xFF;
    return (int)(20 + mlen);
}

static int stun_build_binding_success(uint8_t *out,
                               const uint8_t txid[12],
                               const struct sockaddr_in *src) {
    if (BUFFER_SIZE < 20 + 12 + 8) return -1; // header + XOR-MAPPED-ADDRESS + fingerprint
    stun_write_header(out, STUN_BINDING_RESP, 0, (uint8_t*)txid);
    size_t mlen = 0;
    mlen += stun_attr_xor_mapped_addr(out + 20 + mlen, src);
    mlen += stun_attr_fingerprint(out, 20 + mlen);
    out[2] = (mlen >> 8) & 0xFF;
    out[3] = mlen & 0xFF;
    return (int)(20 + mlen);
}

#define STUN_DATA_IND_HEADER 24

static int stun_build_frame(uint8_t *header, int payload_length,
                                obfuscator_config_t *config,
                                client_entry_t *client,
                                direction_t direction) {
    (void)config; (void)client; (void)direction;
    uint8_t txid[12];
    fast_rand_bytes(txid, 12);
    stun_write_header(header, STUN_TYPE_DATA_IND, 0, txid);
    header[20] = STUN_ATTR_DATA >> 8;
    header[21] = STUN_ATTR_DATA & 0xFF;
    header[22] = (payload_length >> 8) & 0xFF;
    header[23] = payload_length & 0xFF;
    return STUN_DATA_IND_HEADER;
}

static int stun_unwrap(uint8_t *buf, size_t len) {
    if (len < 20 + 4) return -1;

    uint16_t msg_type = (buf[0] << 8) | buf[1];
    if (msg_type != STUN_TYPE_DATA_IND) return -1;

    uint16_t msg_len = (buf[2] << 8) | buf[3];
    if ((size_t)msg_len + 20 > len) return -1;

    uint16_t attr_type = (buf[20] << 8) | buf[21];
    if (attr_type != STUN_ATTR_DATA) return -1;

    uint16_t data_len = (buf[22] << 8) | buf[23];
    if ((size_t)data_len + 24 > len) return -1;

    return data_len;
}

static void stun_send_logged(send_data_callback_t cb, uint8_t *buffer, int len,
                                const char *what, const struct sockaddr_in *addr) {
    int sent = cb(buffer, len);
    if (sent < 0) {
        serror("Can't send %s to %s:%d", what, ipv4_text(addr->sin_addr).s, ntohs(addr->sin_port));
    } else if (sent != len) {
        log(LL_WARN, "Partial send of %s to %s:%d (%d of %d bytes)", what, ipv4_text(addr->sin_addr).s, ntohs(addr->sin_port), sent, len);
    } else {
        log(LL_TRACE, "Sent %s (%d bytes) to %s:%d", what, len, ipv4_text(addr->sin_addr).s, ntohs(addr->sin_port));
    }
}

static int unbound_reply_allowed(void) {
    static _Thread_local long window_start;
    static _Thread_local int replies;
    long now = now_ms();
    if (now - window_start >= 1000) {
        window_start = now;
        replies = 0;
    }
    return replies++ < STUN_UNBOUND_REPLIES_PER_SEC;
}

void stun_on_handshake_req(obfuscator_config_t *config,
                                client_entry_t *client,
                                direction_t direction,
                                const struct sockaddr_in *src_addr,
                                const struct sockaddr_in *dest_addr,
                                send_data_callback_t send_back_callback,
                                send_data_callback_t send_forward_callback) {
    uint8_t buffer[128];
    int len = stun_build_binding_request(buffer);
    if (len < 0) return;
    stun_send_logged(send_forward_callback, buffer, len, "STUN binding request", dest_addr);
}

int stun_on_data_unwrap(uint8_t *buffer, int length,
                                obfuscator_config_t *config,
                                client_entry_t *client,
                                direction_t direction,
                                const struct sockaddr_in *src_addr,
                                const struct sockaddr_in *dest_addr,
                                send_data_callback_t send_back_callback,
                                send_data_callback_t send_forward_callback,
                                int *out_offset) {
    *out_offset = 0;
    if (!stun_check_magic(buffer, length)) {
            return -EINVAL;
    }

    uint16_t stun_type = stun_peek_type(buffer);

    switch (stun_type) {
    case STUN_BINDING_REQ: {
        if (!client && !unbound_reply_allowed()) return 0;
        log(LL_TRACE, "Received STUN Binding Request from %s:%d", ipv4_text(src_addr->sin_addr).s, ntohs(src_addr->sin_port));
        uint8_t txid[12];
        memcpy(txid, buffer + 8, 12);
        int resp_len = stun_build_binding_success(buffer, txid, src_addr);
        if (resp_len > 0) {
            stun_send_logged(send_back_callback, buffer, resp_len, "STUN Binding Success Response", src_addr);
        } else {
            log(LL_ERROR, "Failed to build STUN Binding Success Response");
        }
        return 0;
    }
    case STUN_BINDING_RESP:
        log(LL_TRACE, "Received STUN Binding Success Response from %s:%d, ignoring", ipv4_text(src_addr->sin_addr).s, ntohs(src_addr->sin_port));
        return 0;
    case STUN_TYPE_DATA_IND:
        length = stun_unwrap(buffer, length);
        if (length < 0) {
            log(LL_DEBUG, "Failed to unwrap STUN Data Indication from %s:%d", ipv4_text(src_addr->sin_addr).s, ntohs(src_addr->sin_port));
            return length;
        }
        *out_offset = STUN_DATA_IND_HEADER;
        log(LL_TRACE, "Unwrapped STUN Data Indication from %s:%d (%d bytes)", ipv4_text(src_addr->sin_addr).s, ntohs(src_addr->sin_port), length);
        return length;
    default:
        log(LL_DEBUG, "Received unknown STUN type %04X from %s:%d, ignoring", stun_type, ipv4_text(src_addr->sin_addr).s, ntohs(src_addr->sin_port));
        return 0;
    }
}

void stun_on_timer(obfuscator_config_t *config,
                                client_entry_t *client,
                                const struct sockaddr_in *client_addr,
                                const struct sockaddr_in *server_addr,
                                send_data_callback_t send_to_client_callback,
                                send_data_callback_t send_to_server_callback) {
    uint8_t buffer[128];
    int len = stun_build_binding_request(buffer);
    if (len < 0) return;

    if (client->client_obfuscated) {
        stun_send_logged(send_to_client_callback, buffer, len, "STUN binding request", client_addr);
    }
    if (client->server_obfuscated) {
        stun_send_logged(send_to_server_callback, buffer, len, "STUN binding request", server_addr);
    }
}

masking_handler_t stun_masking_handler = {
    .name = "STUN",
    .on_handshake_req = stun_on_handshake_req,
    .on_data_unwrap = stun_on_data_unwrap,
    .on_timer = stun_on_timer,
    .build_frame = stun_build_frame,
    .timer_interval_s = 10, // 10 seconds
};

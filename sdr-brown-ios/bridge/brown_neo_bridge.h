// SPDX-License-Identifier: GPL-3.0-or-later
#ifndef BROWN_NEO_BRIDGE_H
#define BROWN_NEO_BRIDGE_H
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct bnb_session bnb_session;
enum bnb_status { BNB_STARTING = 0, BNB_RUNNING = 1, BNB_FINISHED = 2, BNB_FAILED = 3 };
bnb_session* bnb_start(const char* mode, uint32_t rate, uint32_t frequency);
int bnb_get_status(const bnb_session* session);
int bnb_get_result(const bnb_session* session);
size_t bnb_send_iq(bnb_session* session, const float* iq, size_t complex_count);
int bnb_read_audio(bnb_session* session, void* output, size_t capacity);
// Stop all producer/consumer calls before destroying the session.
void bnb_stop(bnb_session* session);
#ifdef __cplusplus
}
#endif
#endif

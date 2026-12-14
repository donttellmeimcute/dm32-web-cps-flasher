// SPDX-License-Identifier: GPL-3.0-or-later
#include <dsp/types.h>
#include "brown_vfo_tap.hpp"
#include <array>
// Link the actual upstream decoder and instantiate the adapter with Brown's
// native sample type. This is cross-linked only, never uploaded as an app.
int main() {
    auto* session=bnb_start("-fa",96000,438075000);
    if(!session) return 1;
    std::array<dsp::complex_t,150> iq{};
    bnb_push_brown_vfo(session,iq.data(),iq.size());
    std::array<unsigned char,65536> audio{};
    bnb_read_audio(session,audio.data(),audio.size());
    bnb_stop(session);
    return 0;
}

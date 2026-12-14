// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "brown_neo_bridge.h"
#include <algorithm>
#include <array>
#include <cstddef>
// Feed channelized complex samples before discriminator and slicer.
template<class BrownComplex>
std::size_t bnb_push_brown_vfo(bnb_session* session,const BrownComplex* src,std::size_t count) {
    if (!session || !src) return 0;
    std::array<float,300> iq{};
    std::size_t done=0;
    while(done<count) {
        auto n=std::min<std::size_t>(150,count-done);
        for(std::size_t i=0;i<n;++i) {
            iq[2*i]=src[done+i].re;
            iq[2*i+1]=src[done+i].im;
        }
        auto sent=bnb_send_iq(session,iq.data(),n);
        done+=sent;
        if(sent!=n) break;
    }
    return done;
}

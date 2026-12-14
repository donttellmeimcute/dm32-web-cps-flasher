// SPDX-License-Identifier: GPL-3.0-or-later
#include "brown_neo_bridge.h"
#include <dsd-neo/core/init.h>
#include <dsd-neo/core/opts.h>
#include <dsd-neo/core/state.h>
#include <dsd-neo/engine/engine.h>
#include <dsd-neo/runtime/bootstrap.h>
#include <dsd-neo/runtime/exitflag.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include <unistd.h>
#include <atomic>
#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <mutex>
#include <new>
#include <string>
#include <thread>
#include <vector>
#include <limits>
#include <algorithm>
static_assert(sizeof(float)==4 && std::numeric_limits<float>::is_iec559,"cf32 requires IEEE binary32");
#if defined(__BYTE_ORDER__) && __BYTE_ORDER__ != __ORDER_LITTLE_ENDIAN__
#error "Little endian required"
#endif
namespace {
std::mutex owner_mutex;
bool owned=false;
struct Socket {
    int fd=-1;
    ~Socket(){if(fd>=0) close(fd);}
    Socket()=default;
    Socket(const Socket&)=delete;
    Socket& operator=(const Socket&)=delete;
};
sockaddr_in loopback(uint16_t port) {
    sockaddr_in a{};
#if defined(__APPLE__)
    a.sin_len=sizeof(a);
#endif
    a.sin_family=AF_INET;
    a.sin_port=htons(port);
    a.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
    return a;
}
bool bind_ephemeral(Socket& s,uint16_t& port) {
    s.fd=socket(AF_INET,SOCK_DGRAM,0);
    if(s.fd<0) return false;
    auto a=loopback(0);
    if(bind(s.fd,reinterpret_cast<const sockaddr*>(&a),sizeof(a))!=0) return false;
    socklen_t n=sizeof(a);
    if(getsockname(s.fd,reinterpret_cast<sockaddr*>(&a),&n)!=0) return false;
    port=ntohs(a.sin_port);
    return true;
}
bool valid_mode(const char* mode) {
    if(!mode) return false;
    for(auto m:{"-fa","-ft","-fs","-fr","-f1","-f2","-fd","-fx","-fy","-fz","-fi","-fn","-fp","-fm","-fT"})
        if(std::strcmp(mode,m)==0) return true;
    return false;
}
struct FreeOpts {void operator()(dsd_opts* p)const{if(p){freeOpts(p);std::free(p);}}};
struct FreeState {void operator()(dsd_state* p)const{if(p){freeState(p);std::free(p);}}};
}
struct bnb_session {
    Socket sender,receiver;
    sockaddr_in dest{};
    std::thread worker;
    std::atomic<bool> stop{false};
    std::atomic<int> status{BNB_STARTING},result{-1};
    std::string mode,input,output;
};
namespace {
int on_start(dsd_opts*,dsd_state*,void* ctx) {
    auto* s=static_cast<bnb_session*>(ctx);
    s->status.store(BNB_RUNNING,std::memory_order_release);
    if(s->stop.load(std::memory_order_acquire)) dsd_exitflag_store(1);
    return 0;
}
void on_stop(dsd_opts*,dsd_state*,void*){}
void run(bnb_session* s) {
    int rc=1;
    bool ran=false;
    try {
        std::vector<std::string> args={"dsd-neo",s->mode,"-i",s->input,"-o",s->output,"--frontend","none"};
        std::vector<char*> argv;
        argv.reserve(args.size()+1);
        for(auto& a:args) argv.push_back(&a[0]);
        argv.push_back(nullptr);
        auto* raw_opts=static_cast<dsd_opts*>(std::calloc(1,sizeof(dsd_opts)));
        auto* raw_state=static_cast<dsd_state*>(std::calloc(1,sizeof(dsd_state)));
        if(!raw_opts||!raw_state){std::free(raw_opts);std::free(raw_state);throw std::bad_alloc();}
        dsd_exitflag_store(0);
        initOpts(raw_opts);initState(raw_state);
        std::unique_ptr<dsd_opts,FreeOpts> opts(raw_opts);
        std::unique_ptr<dsd_state,FreeState> state(raw_state);
        if(!state->init_failed&&!s->stop.load()) {
            int boot=dsd_runtime_bootstrap(static_cast<int>(args.size()),argv.data(),opts.get(),state.get(),nullptr,&rc);
            if(boot==DSD_BOOTSTRAP_CONTINUE&&!s->stop.load()){
                const dsd_engine_lifecycle_hooks hooks{on_start,on_stop,s};
                ran=true;
                rc=dsd_engine_run_with_lifecycle(opts.get(),state.get(),&hooks);
            }
        }
        if(!ran) dsd_engine_release_outputs(opts.get(),state.get());
    } catch(...){rc=1;}
    s->result.store(rc,std::memory_order_release);
    s->status.store((rc==0||s->stop.load())?BNB_FINISHED:BNB_FAILED,std::memory_order_release);
}
}
extern "C" bnb_session* bnb_start(const char* mode,uint32_t rate,uint32_t frequency){
    if(!valid_mode(mode)||rate<8000||rate>3200000) return nullptr;
    if(std::strcmp(mode,"-fT")==0&&rate<25000) return nullptr;
    std::lock_guard<std::mutex> lock(owner_mutex);
    if(owned) return nullptr;
    try {
        auto s=std::make_unique<bnb_session>();
        uint16_t out_port=0,in_port=0,sender_port=0;
        if(!bind_ephemeral(s->receiver,out_port)||out_port>65533||!bind_ephemeral(s->sender,sender_port)) return nullptr;
        {Socket probe;if(!bind_ephemeral(probe,in_port)) return nullptr;}
        s->dest=loopback(in_port);
        s->mode=mode;
        s->input="iqudp:127.0.0.1:"+std::to_string(in_port)+":"+std::to_string(rate)+":cf32";
        if(frequency) s->input+=":"+std::to_string(frequency);
        s->output="udp:127.0.0.1:"+std::to_string(out_port);
        s->worker=std::thread(run,s.get());
        owned=true;
        return s.release();
    }catch(...){return nullptr;}
}
extern "C" int bnb_get_status(const bnb_session* s){return s?s->status.load(std::memory_order_acquire):BNB_FAILED;}
extern "C" int bnb_get_result(const bnb_session* s){return s?s->result.load(std::memory_order_acquire):-1;}
extern "C" size_t bnb_send_iq(bnb_session* s,const float* iq,size_t count){
    if(!s||!iq||bnb_get_status(s)!=BNB_RUNNING||count>SIZE_MAX/(2*sizeof(float))) return 0;
    size_t total=0;
    while(total<count){
        size_t chunk=std::min<size_t>(150,count-total);
        size_t bytes=chunk*2*sizeof(float);
        auto n=sendto(s->sender.fd,iq+2*total,bytes,MSG_DONTWAIT,reinterpret_cast<const sockaddr*>(&s->dest),sizeof(s->dest));
        if(n<0||static_cast<size_t>(n)!=bytes) break;
        total+=chunk;
    }
    return total;
}
extern "C" int bnb_read_audio(bnb_session* s,void* output,size_t capacity){
    if(!s||!output||capacity<65536) return -1;
    auto n=recv(s->receiver.fd,output,capacity,MSG_DONTWAIT);
    if(n<0&&(errno==EAGAIN||errno==EWOULDBLOCK||errno==EINTR)) return 0;
    return static_cast<int>(n);
}
extern "C" void bnb_stop(bnb_session* s){
    if(!s) return;
    std::lock_guard<std::mutex> lock(owner_mutex);
    s->stop.store(true,std::memory_order_release);
    dsd_exitflag_store(1);
    if(s->worker.joinable()) s->worker.join();
    delete s;
    owned=false;
}

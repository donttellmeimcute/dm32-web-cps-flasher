#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
port="$root/sdr-brown-ios"
neo="$root/upstream-neo"
brown="$root/upstream-brown"
vcpkg="$root/vcpkg"
cd "$root"
xcodebuild -version
xcrun --sdk iphoneos --show-sdk-path
cmake --version
ninja --version
test "$(git -C "$neo" rev-parse HEAD)" = 5ccf6402ba1176d7568f6bf01f2e812c9c49bd5e
test "$(git -C "$brown" rev-parse HEAD)" = c4535db9403c85e0088496f609ed04aa1fba6feb
"$vcpkg/bootstrap-vcpkg.sh" -disableMetrics
cp -R "$port/bridge" "$neo/ios_brown_bridge"
printf '\nadd_subdirectory(ios_brown_bridge)\n' >> "$neo/CMakeLists.txt"
cmake -S "$neo" -B "$root/build-sdr-ios" -G Ninja \
  -DCMAKE_TOOLCHAIN_FILE="$vcpkg/scripts/buildsystems/vcpkg.cmake" \
  -DVCPKG_TARGET_TRIPLET=arm64-ios-static-release \
  -DVCPKG_HOST_TRIPLET=x64-osx \
  -DVCPKG_MANIFEST_DIR="$port" \
  -DVCPKG_OVERLAY_TRIPLETS="$port/triplets" \
  -DVCPKG_OVERLAY_PORTS="$neo/vcpkg-ports" \
  -DCMAKE_SYSTEM_NAME=iOS -DCMAKE_OSX_SYSROOT=iphoneos \
  -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=16.0 \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_XCODE_ATTRIBUTE_CODE_SIGNING_ALLOWED=NO \
  -DCMAKE_TRY_COMPILE_TARGET_TYPE=STATIC_LIBRARY \
  -DBROWN_CORE_ROOT="$brown/core/src" \
  -DDSD_ENABLE_NATIVE=OFF -DDSD_WARNINGS_AS_ERRORS=OFF \
  -DDSD_AUDIO_BACKEND=none -DDSD_FORCE_RADIO_PIPELINE=ON \
  -DDSD_ENABLE_RTLSDR=OFF -DDSD_ENABLE_AIRSPY=OFF -DDSD_ENABLE_SOAPYSDR=OFF \
  -DDSD_ENABLE_TERMINAL_UI=OFF -DDSD_ENABLE_QT_UI=OFF -DDSD_ENABLE_API=OFF \
  -DDSD_REQUIRE_CODEC2=ON -DBUILD_TESTING=OFF
cmake --build "$root/build-sdr-ios" --target brown_neo_link_smoke -j 4
exe="$root/build-sdr-ios/ios_brown_bridge/brown_neo_link_smoke"
test -f "$exe"
xcrun lipo -archs "$exe" | grep -w arm64
xcrun vtool -show-build "$exe"
xcrun vtool -show-build "$exe" | grep -E 'platform IOS$'
echo "iPhone device link passed (not an installable app and not a runtime test)"

#!/bin/bash
set -e

# ==============================================================================
# Android Runtime Service v3
# Non-blocking startup
# ==============================================================================

export ANDROID_HOME=/opt/android-sdk
export ANDROID_SDK_ROOT=/opt/android-sdk
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export GRADLE_HOME=/opt/gradle
export GRADLE_CACHE_ROOT=/app/.gradle-cache
export GRADLE_USER_HOME=/app/.gradle-cache/bootstrap
export ANDROID_AVD_HOME=/root/.android/avd

export PATH="${JAVA_HOME}/bin:${GRADLE_HOME}/bin:${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools:${ANDROID_HOME}/emulator:/usr/local/bin:${PATH}"

SDKMANAGER_BIN="${ANDROID_HOME}/cmdline-tools/latest/bin/sdkmanager"
ADB_BIN="${ANDROID_HOME}/platform-tools/adb"

echo
echo "==============================================================="
echo " Android Runtime Service v3"
echo "==============================================================="
echo "ANDROID_HOME=${ANDROID_HOME}"
echo "JAVA_HOME=${JAVA_HOME}"
echo "GRADLE_HOME=${GRADLE_HOME}"
echo

###############################################################################
# Validate Java
###############################################################################

if ! command -v java >/dev/null; then
    echo "Java not found."
    exit 1
fi

java -version

###############################################################################
# Validate Gradle
###############################################################################

if ! command -v gradle >/dev/null; then
    echo "Gradle not found."
    exit 1
fi

gradle --version | head -5

###############################################################################
# Ensure directories
###############################################################################

mkdir -p "${ANDROID_HOME}"
mkdir -p "${ANDROID_AVD_HOME}"
mkdir -p "${GRADLE_CACHE_ROOT}"
mkdir -p "${GRADLE_USER_HOME}"

###############################################################################
# Install command line tools (only once)
###############################################################################

if [ ! -f "${SDKMANAGER_BIN}" ]; then

    echo
    echo "Downloading Android Command Line Tools..."

    mkdir -p "${ANDROID_HOME}/cmdline-tools"

    curl -fsSL \
        https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip \
        -o /tmp/cmdline-tools.zip

    unzip -q /tmp/cmdline-tools.zip -d /tmp/sdk

    mv /tmp/sdk/cmdline-tools \
       "${ANDROID_HOME}/cmdline-tools/latest"

    rm -rf /tmp/sdk
    rm -f /tmp/cmdline-tools.zip

fi

###############################################################################
# Install SDK packages in BACKGROUND
###############################################################################

install_sdk() {

touch /tmp/android-sdk-ready
echo "Android SDK is ready."
    echo
    echo "Accepting Android licenses..."

    yes | "${SDKMANAGER_BIN}" --licenses >/dev/null 2>&1 || true

    echo
    echo "Installing Android SDK packages..."

    "${SDKMANAGER_BIN}" \
        "platform-tools" \
        "platforms;android-34" \
        "build-tools;34.0.0" \
        "emulator" \
        "system-images;android-34;google_apis;x86_64"

    echo
    echo "SDK installation finished."

    if [ -f "${ADB_BIN}" ]; then
        "${ADB_BIN}" start-server || true
    fi

}

###############################################################################
# Start SDK installation ONLY if needed
###############################################################################

if [ ! -d "${ANDROID_HOME}/platform-tools" ]; then

    echo
    echo "Android SDK not installed."
    echo "Installing in background..."

    install_sdk &

else

    echo
    echo "Android SDK already installed."

    if [ -f "${ADB_BIN}" ]; then
        "${ADB_BIN}" start-server || true
    fi

fi

###############################################################################
# Hardware Acceleration
###############################################################################

if [ -e /dev/kvm ]; then

    echo "KVM detected."

    chmod 666 /dev/kvm || true

else

    echo "Software rendering only."

fi

###############################################################################
# Start Node server IMMEDIATELY
###############################################################################

echo
echo "Starting Android Runtime Server..."
echo
echo "Waiting 2 seconds for background initialization..."
sleep 2

exec node /app/dist/server.js
